// ゲーム進行の中枢。物理イベント → 効果（FNC-002）→ 演出（FNC-005）/ 音（FNC-006）/ ラウンド判定（FNC-003）
import { type Sfx, sound } from "../audio/audio";
import { type Ball, type PhysEvent, World } from "../physics/world";
import { Fx } from "../render/fx";
import { CATALOG, type ObjectInstance, type ObjectKind } from "./catalog";
import { BOMB_RADIUS, computeHit, cooldown, zapTargets } from "./effects";
import { COMBO_WINDOW, LEFTOVER_BALL_BONUS, MAX_BALL_MULT, clearReward, interest, points } from "./rules";
import { type RunState, newRun, openShop, startNextRound, target } from "./state";
import { SLOTS } from "./table";

export type Phase = "title" | "play" | "result" | "shop" | "gameover";
export type Mood = "normal" | "happy" | "wow" | "sad";

export interface RoundResult {
  cleared: boolean;
  score: number;
  target: number;
  reward: number;
  interest: number;
  ballBonus: number;
}

export interface GameListener {
  hud(): void;
  roundEnd(r: RoundResult): void;
  mascot(mood: Mood, line: string): void;
}

const MAX_BALLS = 6;
const MAX_CHAIN_DEPTH = 4;
const SFX_BY_KIND: Record<string, Sfx> = {
  peg: "peg",
  bumper: "hit",
  coin: "coin",
  mult: "mult",
  lucky: "hit",
  bomb: "bomb",
  zap: "zap",
  split: "split",
};

export class Game {
  run: RunState = newRun(SLOTS.length);
  world = new World();
  fx = new Fx();
  phase: Phase = "title";
  combo = 0;
  comboTimer = 0;
  charge = 0;
  charging = false;
  time = 0;
  /** 描画用: オブジェクトの脈動（ヒット直後 1 → 0） */
  pulse = new Map<number, number>();
  targetReached = false;
  rng: () => number = Math.random;
  private objCd = new Map<number, number>();
  private endTimer = -1;

  constructor(private listener: GameListener) {}

  newGame(): void {
    this.run = newRun(SLOTS.length);
    this.startRound();
    this.listener.mascot("happy", "いっぱい当てて稼ぐにゃ！");
  }

  startRound(): void {
    this.world = new World();
    this.syncColliders();
    this.world.spawnOnPlunger();
    this.combo = 0;
    this.comboTimer = 0;
    this.targetReached = false;
    this.endTimer = -1;
    this.objCd.clear();
    this.phase = "play";
    this.listener.hud();
  }

  nextRound(): void {
    startNextRound(this.run);
    this.startRound();
    this.listener.mascot(
      "normal",
      `ラウンド ${this.run.round}！目標 ${target(this.run).toLocaleString()} 点`,
    );
  }

  goShop(): void {
    openShop(this.run, this.rng);
    this.phase = "shop";
    this.listener.hud();
  }

  onBought(kind: ObjectKind): void {
    this.listener.mascot("happy", `${CATALOG[kind].name}を置いたにゃ！`);
  }

  syncColliders(): void {
    this.world.colliders = this.run.objects.map((o) => ({
      objId: o.id,
      kind: o.kind,
      x: SLOTS[o.slot].x,
      y: SLOTS[o.slot].y,
      r: CATALOG[o.kind].radius,
    }));
  }

  // ---- 入力 ----
  setFlipper(side: "L" | "R", pressed: boolean): void {
    for (const f of this.world.flippers) {
      if (f.side !== side) continue;
      if (pressed && !f.pressed && this.phase === "play") sound.play("flip");
      f.pressed = pressed;
    }
  }

  chargeStart(): void {
    if (this.phase !== "play" || !this.world.plungerBall()) return;
    this.charging = true;
    this.charge = 0;
  }

  chargeRelease(): void {
    if (!this.charging) return;
    this.charging = false;
    const b = this.world.launch(this.charge);
    if (!b) return;
    if (b.fresh) {
      b.fresh = false;
      this.run.ballsLeft--;
    }
    sound.play("launch");
    this.fx.burst(b.x, b.y, "#fde68a", 20, 200, 3, -200);
    this.charge = 0;
    this.listener.hud();
  }

  // ---- 更新 ----
  update(dt: number): void {
    this.time += dt;
    this.fx.update(dt);
    for (const [id, p] of this.pulse) {
      const np = p - dt * 4;
      if (np <= 0) this.pulse.delete(id);
      else this.pulse.set(id, np);
    }
    if (this.phase !== "play") return;
    if (this.charging) this.charge = Math.min(1, this.charge + dt);
    this.comboTimer -= dt;
    if (this.comboTimer <= 0 && this.combo > 0) {
      this.combo = 0;
      this.listener.hud();
    }
    sound.intensity = Math.min(1, this.combo / 15);

    let simDt = dt;
    if (this.fx.hitStop > 0) {
      this.fx.hitStop -= dt;
      simDt *= 0.12;
    }
    const events = this.world.step(simDt);
    for (const e of events) this.handle(e);

    if (this.endTimer >= 0) {
      this.endTimer -= dt;
      if (this.endTimer < 0) this.endRound();
    }
  }

  private handle(e: PhysEvent): void {
    switch (e.type) {
      case "object": {
        const ball = this.world.balls.find((b) => b.id === e.ballId);
        this.activate(e.objId, ball ?? null, 0);
        break;
      }
      case "sling":
        sound.play("sling", this.combo);
        this.fx.burst(e.x, e.y, "#fef08a", 10, 220);
        this.addScore(3, null, e.x, e.y, false);
        break;
      case "flipper":
        this.fx.burst(e.x, e.y, "#e0f2fe", 4, 120, 2);
        break;
      case "wall":
        break;
      case "drain":
        this.onDrain();
        break;
    }
  }

  private onDrain(): void {
    // world.step の後で drain 済みボールは除去されている。他のボールが残っていれば続行
    if (this.world.balls.length > 0) return;
    sound.play("drain");
    this.fx.doFlash(0.25, "#ef4444");
    if (this.run.ballsLeft > 0) {
      this.world.spawnOnPlunger();
      const left = this.run.ballsLeft;
      this.listener.mascot("sad", left === 1 ? "ラスト 1 球…がんばるにゃ" : `あと ${left} 球にゃ`);
    } else {
      this.endTimer = 1.0;
    }
    this.listener.hud();
  }

  private addScore(base: number, ball: Ball | null, x: number, y: number, countCombo: boolean): number {
    if (countCombo) {
      this.combo++;
      this.comboTimer = COMBO_WINDOW;
    }
    const pts = points(base, ball?.mult ?? 1, this.combo);
    this.run.score += pts;
    this.run.totalScore += pts;
    if (pts > 0)
      this.fx.text(x, y - 18, `+${pts.toLocaleString()}`, "#fff", Math.min(40, 14 + Math.sqrt(pts)));
    if (!this.targetReached && this.run.score >= target(this.run)) {
      this.targetReached = true;
      sound.play("clear");
      this.fx.doFlash(0.5, "#a7f3d0");
      this.fx.text(221, 330, "TARGET CLEAR!", "#6ee7b7", 44);
      for (let i = 0; i < 5; i++) this.fx.burst(60 + i * 80, 300, "#6ee7b7", 30, 420);
      this.fx.addHitStop(0.2);
      this.listener.mascot("happy", "目標達成にゃ！");
      // 目標到達で即クリア（演出の余韻を残して終了）
      if (this.endTimer < 0) this.endTimer = 1.6;
    }
    this.listener.hud();
    return pts;
  }

  activate(objId: number, ball: Ball | null, depth: number): void {
    const o = this.run.objects.find((x) => x.id === objId);
    if (!o) return;
    if ((this.objCd.get(o.id) ?? -1) > this.time) return;
    this.objCd.set(o.id, this.time + cooldown(o.kind, o.level));
    const pos = SLOTS[o.slot];
    const def = CATALOG[o.kind];
    const out = computeHit(o.kind, o.level, this.rng);
    this.pulse.set(o.id, 1);

    if (out.multAdd && ball) {
      ball.mult = Math.min(MAX_BALL_MULT, ball.mult + out.multAdd);
      this.fx.text(pos.x, pos.y + 20, `×${ball.mult.toFixed(1)}`, "#c4b5fd", 20);
    }
    // コンボはボールの直接ヒットだけで加算（連鎖では増やさない）
    const pts = this.addScore(out.base, ball, pos.x, pos.y, depth === 0 && ball !== null);
    if (out.money) {
      this.run.money += out.money;
      this.fx.text(pos.x + 24, pos.y - 34, `+$${out.money}`, "#facc15", 20);
      this.fx.burst(pos.x, pos.y, "#facc15", 6 + out.money * 3, 300, 3, 600);
      this.listener.hud();
    }
    this.fx.burst(pos.x, pos.y, def.color, Math.min(40, 8 + pts / 8), 200 + Math.min(300, pts));
    this.fx.ring(pos.x, pos.y, def.color, def.radius + 18 + Math.min(40, pts / 10));
    sound.play(SFX_BY_KIND[o.kind], this.combo);
    if (pts >= 200) {
      this.fx.addShake(Math.min(14, pts / 60));
      this.fx.addHitStop(0.04);
    }
    if (this.combo > 0 && this.combo % 10 === 0) {
      this.fx.text(221, 420, `${this.combo} COMBO!`, "#f0abfc", 36);
      this.fx.doFlash(0.2, "#f0abfc");
      this.listener.mascot("wow", `${this.combo} コンボ！すごいにゃ！`);
    }

    if (out.jackpot) {
      sound.play("jackpot");
      this.fx.text(pos.x, pos.y - 50, "JACKPOT!!", "#fde047", 42);
      this.fx.doFlash(0.6, "#fde047");
      this.fx.addShake(16);
      this.fx.addHitStop(0.12);
      for (let i = 0; i < 3; i++) this.fx.ring(pos.x, pos.y, "#fde047", 80 + i * 40, 6, 0.5 + i * 0.1);
      this.fx.burst(pos.x, pos.y, "#fde047", 80, 520, 4);
      this.listener.mascot("wow", "じゃ、じゃっくぽっとにゃーー！！");
    }
    if (depth >= MAX_CHAIN_DEPTH) return;
    switch (out.special) {
      case "bomb":
        this.explode(o, depth);
        break;
      case "zap":
        this.zap(o, ball, depth);
        break;
      case "split":
        this.split(o, ball);
        break;
      default:
        break;
    }
  }

  private explode(o: ObjectInstance, depth: number): void {
    const p = SLOTS[o.slot];
    this.fx.doFlash(0.45, "#fb923c");
    this.fx.addShake(14);
    this.fx.addHitStop(0.07);
    this.fx.ring(p.x, p.y, "#fdba74", BOMB_RADIUS, 8, 0.45);
    this.fx.ring(p.x, p.y, "#fff7ed", BOMB_RADIUS * 0.6, 4, 0.3);
    this.fx.burst(p.x, p.y, "#fb923c", 60, 480, 4);
    this.fx.burst(p.x, p.y, "#fef3c7", 30, 300, 2);
    for (const b of this.world.balls) {
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      if (d < BOMB_RADIUS && d > 1 && !b.onPlunger) {
        b.vx += ((b.x - p.x) / d) * 500;
        b.vy += ((b.y - p.y) / d) * 500;
      }
    }
    for (const other of this.run.objects) {
      if (other.id === o.id) continue;
      const q = SLOTS[other.slot];
      if (Math.hypot(q.x - p.x, q.y - p.y) <= BOMB_RADIUS) this.activate(other.id, null, depth + 1);
    }
  }

  private zap(o: ObjectInstance, ball: Ball | null, depth: number): void {
    const p = SLOTS[o.slot];
    const others = this.run.objects.filter((x) => x.id !== o.id);
    const n = Math.min(others.length, zapTargets(o.level));
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(this.rng() * others.length);
      const t = others.splice(idx, 1)[0];
      const q = SLOTS[t.slot];
      this.fx.bolt(p.x, p.y, q.x, q.y);
      this.activate(t.id, ball, depth + 1);
    }
    this.fx.doFlash(0.15, "#67e8f9");
  }

  private split(o: ObjectInstance, ball: Ball | null): void {
    const live = this.world.balls.filter((b) => !b.onPlunger).length;
    if (live >= MAX_BALLS) return;
    const p = SLOTS[o.slot];
    const a = -Math.PI / 2 + (this.rng() - 0.5) * 1.6;
    const r = CATALOG[o.kind].radius + 12;
    this.world.spawnAt(
      p.x + Math.cos(a) * r,
      p.y + Math.sin(a) * r,
      Math.cos(a) * 600,
      Math.sin(a) * 600,
      ball?.mult ?? 1,
    );
    this.fx.text(p.x, p.y - 30, "MULTI BALL!", "#fca5a5", 26);
    this.fx.ring(p.x, p.y, "#fca5a5", 70, 5);
    this.listener.mascot("wow", "ボールが増えたにゃ！");
  }

  private endRound(): void {
    const s = this.run;
    const tgt = target(s);
    const cleared = s.score >= tgt;
    if (cleared) {
      const intr = interest(s.money);
      const ballBonus = s.ballsLeft * LEFTOVER_BALL_BONUS;
      const reward = clearReward(s.money) + ballBonus;
      s.money += reward;
      this.phase = "result";
      sound.play("clear");
      this.listener.mascot("happy", `ラウンド ${s.round} クリア！お買い物にゃ`);
      this.listener.roundEnd({ cleared, score: s.score, target: tgt, reward, interest: intr, ballBonus });
    } else {
      this.phase = "gameover";
      sound.play("gameover");
      this.listener.mascot("sad", "ざんねん…もう一回やるにゃ？");
      this.listener.roundEnd({ cleared, score: s.score, target: tgt, reward: 0, interest: 0, ballBonus: 0 });
    }
    this.listener.hud();
  }

  /** E2E / デバッグ用: 目標到達扱いでラウンドを終える */
  debugForceEnd(clear: boolean): void {
    if (this.phase !== "play") return;
    if (clear) this.run.score = Math.max(this.run.score, target(this.run));
    this.world.balls = [];
    this.run.ballsLeft = 0;
    this.endRound();
  }
}
