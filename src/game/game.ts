import { type Sfx, sound } from "../audio/audio";
// ゲーム進行の中枢。物理イベント → 効果（FNC-002）→ 演出（FNC-005）/ 音（FNC-006）/ ラウンド判定（FNC-003）
// ＋ スキル（FNC-011）/ 追加スキル（FNC-017）/ オートフリッパー（FNC-010）/ 施設（FNC-009）/ 制限時間（REQ-014）
import { t } from "../i18n";
import { type Ball, type PhysEvent, World } from "../physics/world";
import { Fx } from "../render/fx";
import { CATALOG, type ObjectInstance, type ObjectKind } from "./catalog";
import { CHARACTERS, type CharacterId } from "./characters";
import { BOMB_RADIUS, computeHit, cooldown, perBallCooldown, zapTargets } from "./effects";
import { ballCapWith } from "./facilities";
import {
  GEMS,
  GEMTOY_MAX_DROPS_PER_ROUND,
  applyGems,
  gemCooldownMul,
  gemName,
  gemtoyDropChance,
  rollGemKind,
  rollGemRank,
} from "./gems";
import { submitBest } from "./records";
import {
  COMBO_WINDOW,
  LEFTOVER_BALL_BONUS,
  MAX_BALL_MULT,
  SAFETY_MAX_BALLS,
  clearReward,
  interest,
  points,
  timeLimit,
} from "./rules";
import {
  SUB_SKILLS,
  SUB_SKILL_DURATION,
  kobanChance,
  longerSec,
  quickRate,
  showerBalls,
  subFeverMult,
  subLevel,
  thunderCount,
} from "./skills";
import {
  type RunState,
  STORAGE,
  addDroppedGem,
  interestCap,
  newRun,
  openShop,
  placed,
  startNextRound,
  target,
} from "./state";
import { type Ranks, type RunRecord, addObjectStat, saveRun } from "./stats";
import { SLOTS } from "./table";
// ゲーム進行の中枢。物理イベント → 効果（FNC-002）→ 演出（FNC-005）/ 音（FNC-006）/ ラウンド判定（FNC-003）
// ＋ スキル（FNC-011）/ オートフリッパー（FNC-010）/ 施設（FNC-009）/ 制限時間（REQ-014）
import { markSkillTipSeen, skillTipSeen } from "./tips";

export type Phase = "title" | "select" | "play" | "result" | "shop" | "gameover";
export type Mood = "normal" | "happy" | "wow" | "sad";

export interface RoundResult {
  cleared: boolean;
  timeUp: boolean;
  score: number;
  target: number;
  reward: number;
  interest: number;
  ballBonus: number;
  newRecord: boolean;
  /** CR-018 ゲームオーバー時のこのプレイの記録と、各統計での順位（ランクインした物だけ） */
  record?: RunRecord;
  ranks?: Ranks;
}

export interface GameListener {
  hud(): void;
  roundEnd(r: RoundResult): void;
  mascot(mood: Mood, line: string): void;
}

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
  gemtoy: "coin",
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
  /** スキルゲージ 0..1 */
  skillCharge = 0;
  /** 効果時間の残り（フィーバー / ゴールドラッシュ） */
  skillTime = 0;
  /** CR-016: ミニフィーバー / こばんの残り秒（メインの skillTime とは別） */
  subFeverTime = 0;
  kobanTime = 0;
  /** オートフリッパー ON/OFF（購入済みのときだけ意味を持つ） */
  autoOn = false;
  /** オートスキル ON/OFF（CR-013 / FNC-012。購入済みのときだけ意味を持つ） */
  autoSkillOn = false;
  /** 制限時間の残り秒。制限なしは null */
  timeLeft: number | null = null;
  private manual = { L: false, R: false };
  private autoHold = { L: -1, R: -1 };
  /** 再発動クールダウン。キーは "objId" または "objId:ballId"（CR-009） */
  private objCd = new Map<string, number>();
  private endTimer = -1;
  private lastTick = -1;

  constructor(private listener: GameListener) {}

  get character() {
    return CHARACTERS[this.run.character];
  }

  get autoActive(): boolean {
    return this.run.autoFlipperOwned && this.autoOn;
  }

  get autoSkillActive(): boolean {
    return this.run.autoSkillOwned && this.autoSkillOn;
  }

  /** CR-019 / FNC-022: タッチ端末（hover: none）なら true。猫のセリフをタッチ向けにする（main.ts が設定） */
  touchUi = false;

  newGame(character: CharacterId): void {
    this.run = newRun(SLOTS.length, character);
    this.autoOn = false;
    this.autoSkillOn = false;
    this.skillCharge = 0;
    this.skillTime = 0;
    this.subFeverTime = 0;
    this.kobanTime = 0;
    this.startRound();
    this.listener.mascot("happy", this.touchUi ? t("m.touchStart") : this.character.line);
  }

  startRound(): void {
    this.world = new World();
    this.world.facilities = { ...this.run.facilities };
    this.syncColliders();
    this.world.spawnOnPlunger();
    this.combo = 0;
    this.comboTimer = 0;
    this.targetReached = false;
    this.endTimer = -1;
    this.skillTime = 0;
    this.subFeverTime = 0;
    this.kobanTime = 0;
    this.timeLeft = timeLimit(this.run.round);
    this.lastTick = -1;
    this.objCd.clear();
    this.run.gemDropsThisRound = 0;
    this.phase = "play";
    this.listener.hud();
  }

  nextRound(): void {
    startNextRound(this.run);
    this.startRound();
    const lim = this.timeLeft !== null ? t("m.lim", { s: this.timeLeft }) : "";
    this.listener.mascot(
      "normal",
      t("m.round", { n: this.run.round, target: target(this.run).toLocaleString(), lim }),
    );
  }

  goShop(): void {
    openShop(this.run, this.rng);
    this.phase = "shop";
    this.listener.hud();
  }

  /** CR-030 / FNC-009: 盤上のボール上限（ボール上限アップの Lv で 200〜700、オーバードライブで〜1200。安全弁 SAFETY_MAX_BALLS を超えない） */
  ballCap(): number {
    return Math.min(SAFETY_MAX_BALLS, ballCapWith(this.run.facilities.ballcap, this.run.overdrive.active));
  }

  /** UI からマスコットに一言しゃべらせる（CR-015 の宝石購入など） */
  say(mood: Mood, line: string): void {
    this.listener.mascot(mood, line);
  }

  onBought(kind: ObjectKind): void {
    const stored = this.run.objects[this.run.objects.length - 1]?.slot === STORAGE;
    this.listener.mascot("happy", t(stored ? "m.stored" : "m.placed", { name: CATALOG[kind].name }));
  }

  /** CR-016: 追加スキルを買った */
  onSkillLearned(replaced: boolean): void {
    this.listener.mascot("happy", t(replaced ? "m.skillSwap" : "m.skillNew"));
  }

  syncColliders(): void {
    this.world.colliders = placed(this.run).map((o) => ({
      objId: o.id,
      kind: o.kind,
      x: SLOTS[o.slot].x,
      y: SLOTS[o.slot].y,
      r: CATALOG[o.kind].radius,
    }));
    this.world.facilities = { ...this.run.facilities };
  }

  // ---- 入力 ----
  setFlipper(side: "L" | "R", pressed: boolean): void {
    this.manual[side] = pressed;
    this.applyFlippers();
  }

  private applyFlippers(): void {
    for (const f of this.world.flippers) {
      const pressed = this.manual[f.side] || this.autoHold[f.side] > 0;
      if (pressed && !f.pressed && this.phase === "play") sound.play("flip");
      f.pressed = pressed;
    }
  }

  toggleAutoSkill(): boolean {
    if (!this.run.autoSkillOwned) return false;
    this.autoSkillOn = !this.autoSkillOn;
    this.listener.mascot("normal", t(this.autoSkillOn ? "m.autoSkillOn" : "m.autoSkillOff"));
    this.listener.hud();
    return true;
  }

  /** FNC-012: いまスキルを撃って効くか（発射待ちだけの間は撃たない・メテオは配置 1 個以上） */
  get skillUseful(): boolean {
    if (this.endTimer >= 0) return false;
    if (!this.world.balls.some((b) => !b.fresh)) return false;
    if (this.run.character === "tora" && placed(this.run).length === 0) return false;
    return true;
  }

  /** CR-013 / FNC-012 オートスキル: ON・満タン・効くときに自動で発動 */
  private updateAutoSkill(): void {
    if (this.autoSkillActive && this.skillReady && this.skillUseful) this.useSkill();
  }

  toggleAuto(): boolean {
    if (!this.run.autoFlipperOwned) return false;
    this.autoOn = !this.autoOn;
    this.listener.mascot("normal", t(this.autoOn ? "m.autoOn" : "m.autoOff"));
    this.listener.hud();
    return true;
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

  // ---- スキル（CR-006） ----
  get skillReady(): boolean {
    return this.phase === "play" && this.skillCharge >= 1 && this.skillTime <= 0;
  }

  useSkill(): boolean {
    if (!this.skillReady) return false;
    const c = this.character;
    this.skillCharge = 0;
    const longer = longerSec(subLevel(this.run.subSkills, "longer"));
    this.skillTime = c.skillDuration > 0 ? c.skillDuration + longer : 0;
    markSkillTipSeen();
    sound.play("skill");
    this.fx.doFlash(0.6, c.color);
    this.fx.addShake(10);
    this.fx.text(221, 300, `${c.skillName}!!`, c.color, 46);
    for (let i = 0; i < 4; i++) this.fx.ring(221, 400, c.color, 120 + i * 60, 6, 0.4 + i * 0.12);
    switch (c.id) {
      case "kuro":
        for (let i = 0; i < 8; i++) {
          if (this.world.balls.length >= this.ballCap()) break;
          const x = 50 + this.rng() * 340;
          this.world.spawnAt(x, 110 + this.rng() * 60, (this.rng() - 0.5) * 400, this.rng() * 200);
          this.fx.burst(x, 130, c.color, 12, 200);
        }
        break;
      case "tora":
        this.objCd.clear();
        for (const o of placed(this.run)) {
          const p = SLOTS[o.slot];
          this.fx.bolt(221, -10, p.x, p.y, "#fca5a5");
          this.activate(o.id, null, 2);
        }
        break;
      default:
        break;
    }
    this.fireSubSkills(longer);
    this.listener.mascot("wow", t("m.skillUse", { skill: c.skillName }));
    this.listener.hud();
    return true;
  }

  /** CR-016 / FNC-017: メインスキルと同時に、スロットの連動スキルを発動する */
  private fireSubSkills(longer: number): void {
    let i = 0;
    for (const sk of this.run.subSkills) {
      const def = SUB_SKILLS[sk.kind];
      if (def.type !== "link") continue;
      i++;
      this.fx.text(221, 300 + i * 36, `＋${def.name}`, def.color, 26);
      switch (sk.kind) {
        case "minifever":
          this.subFeverTime = SUB_SKILL_DURATION + longer;
          break;
        case "koban":
          this.kobanTime = SUB_SKILL_DURATION + longer;
          break;
        case "shower":
          for (let n = 0; n < showerBalls(sk.level); n++) {
            if (this.world.balls.length >= this.ballCap()) break;
            const x = 50 + this.rng() * 340;
            this.world.spawnAt(x, 110 + this.rng() * 60, (this.rng() - 0.5) * 400, this.rng() * 200);
            this.fx.burst(x, 130, def.color, 10, 200);
          }
          break;
        case "thunder": {
          const pool = placed(this.run);
          for (let n = thunderCount(sk.level); n > 0 && pool.length > 0; n--) {
            const [o] = pool.splice(Math.floor(this.rng() * pool.length), 1);
            const p = SLOTS[o.slot];
            this.fx.bolt(221, -10, p.x, p.y, def.color);
            this.objCd.delete(`${o.id}`);
            this.activate(o.id, null, 2);
          }
          break;
        }
        default:
          break;
      }
    }
  }

  /** 得点の倍率（ミケのフィーバー × ミニフィーバー） */
  get scoreBoost(): number {
    const fever = this.run.character === "mike" && this.skillTime > 0 ? 3 : 1;
    const mini = this.subFeverTime > 0 ? subFeverMult(subLevel(this.run.subSkills, "minifever")) : 1;
    return fever * mini;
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
    let maxMult = 1;
    for (const b of this.world.balls) if (b.mult > maxMult) maxMult = b.mult;
    sound.intensity = Math.min(
      1,
      Math.max(this.combo / 15, (maxMult - 1) / 8) + (this.skillTime > 0 ? 0.5 : 0),
    );
    // CR-018 FNC-020: プレイ時間・最大同時ボール数
    const st = this.run.stats;
    st.playSec += dt;
    if (this.world.balls.length > st.maxBalls) st.maxBalls = this.world.balls.length;
    this.updateSkill(dt);
    this.updateAutoSkill();
    this.updateAuto(dt);
    if (this.updateTimer(dt)) return;

    let simDt = dt;
    if (this.fx.hitStop > 0) {
      this.fx.hitStop -= dt;
      simDt *= 0.12;
    }
    const events = this.world.step(simDt);
    for (const e of events) this.handle(e);

    if (this.endTimer >= 0) {
      this.endTimer -= dt;
      if (this.endTimer < 0) this.endRound(false);
    }
  }

  private updateSkill(dt: number): void {
    this.subFeverTime = Math.max(0, this.subFeverTime - dt);
    this.kobanTime = Math.max(0, this.kobanTime - dt);
    if (this.skillTime > 0) {
      this.skillTime -= dt;
      if (this.skillTime <= 0) this.listener.hud();
      return;
    }
    if (this.skillCharge < 1) {
      const before = this.skillCharge;
      this.skillCharge = Math.min(
        1,
        this.skillCharge +
          (dt * quickRate(subLevel(this.run.subSkills, "quick"))) / this.character.skillCharge,
      );
      if (before < 1 && this.skillCharge >= 1) {
        sound.play("buy");
        const name = this.character.skillName;
        let line: string;
        if (!skillTipSeen()) {
          line = this.touchUi ? t("m.readyFirstTouch") : t("m.readyFirstKey");
        } else {
          line = t(this.touchUi ? "m.readyTouch" : "m.readyKey", { name });
        }
        this.listener.mascot("happy", line);
      }
    }
  }

  /** CR-005: ボールがフリッパーに近づいたら自動で短く弾く */
  private updateAuto(dt: number): void {
    for (const side of ["L", "R"] as const) {
      this.autoHold[side] -= dt;
      if (!this.autoActive || this.autoHold[side] > -0.16) continue;
      const f = this.world.flippers.find((x) => x.side === side);
      if (!f) continue;
      const near = this.world.balls.some(
        (b) =>
          !b.onPlunger &&
          b.vy > -150 &&
          b.y < f.py + 14 &&
          b.y > f.py - 70 &&
          (side === "L"
            ? b.x > f.px - 20 && b.x < f.px + f.len + 10
            : b.x < f.px + 20 && b.x > f.px - f.len - 10),
      );
      if (near) this.autoHold[side] = 0.13;
    }
    this.applyFlippers();
  }

  /** CR-007: 制限時間。時間切れでラウンドを終えたら true */
  private updateTimer(dt: number): boolean {
    if (this.timeLeft === null || this.targetReached) return false;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    const sec = Math.ceil(this.timeLeft);
    if (sec !== this.lastTick) {
      this.lastTick = sec;
      if (sec <= 10 && sec > 0) sound.play("tick");
      this.listener.hud();
    }
    if (this.timeLeft <= 0) {
      this.endRound(true);
      return true;
    }
    return false;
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
      case "lift":
        sound.play("lift");
        this.fx.burst(e.x, e.y, "#6ee7b7", 18, 260, 3, -300);
        this.fx.ring(e.x, e.y, "#6ee7b7", 40, 3);
        this.fx.bolt(e.x, e.y, e.tx, e.ty, "#6ee7b7");
        this.fx.ring(e.tx, e.ty, "#6ee7b7", 50, 4);
        this.fx.burst(e.tx, e.ty, "#a7f3d0", 24, 300, 3);
        this.fx.text(e.tx, e.ty + 30, "WARP!", "#6ee7b7", 18);
        break;
      case "fan":
        this.fx.burst(e.x, e.y, "#bfdbfe", 10, 220, 2, -400);
        this.fx.ring(e.x, e.y, "#93c5fd", 26, 2, 0.25);
        break;
      case "kicker":
        sound.play("kicker");
        this.fx.burst(e.x, e.y, "#fbbf24", 30, 380, 3, -200);
        this.fx.ring(e.x, e.y, "#fbbf24", 60, 5);
        this.fx.text(e.x, e.y - 30, "SAVE!", "#fde047", 22);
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
      this.listener.mascot("sad", left === 1 ? t("m.lastBall") : t("m.ballsLeft", { n: left }));
    } else if (!this.targetReached) {
      this.endTimer = 1.0;
    }
    this.listener.hud();
  }

  private addScore(base: number, ball: Ball | null, x: number, y: number, countCombo: boolean): number {
    if (countCombo) {
      this.combo++;
      this.comboTimer = COMBO_WINDOW;
      if (this.combo > this.run.stats.maxCombo) this.run.stats.maxCombo = this.combo;
    }
    const fever = this.scoreBoost;
    const pts = Math.round(points(base, ball?.mult ?? 1, this.combo) * fever);
    this.run.score += pts;
    this.run.totalScore += pts;
    if (ball?.clone) this.run.stats.cloneScore += pts;
    if (pts > 0)
      this.fx.text(
        x,
        y - 18,
        `+${pts.toLocaleString()}`,
        fever > 1 ? "#fdba74" : "#fff",
        Math.min(40, 14 + Math.sqrt(pts)),
      );
    if (!this.targetReached && this.run.score >= target(this.run)) {
      this.targetReached = true;
      sound.play("clear");
      this.fx.doFlash(0.5, "#a7f3d0");
      this.fx.text(221, 330, "TARGET CLEAR!", "#6ee7b7", 44);
      for (let i = 0; i < 5; i++) this.fx.burst(60 + i * 80, 300, "#6ee7b7", 30, 420);
      this.fx.addHitStop(0.2, true);
      this.listener.mascot("happy", t("m.target"));
      // 目標到達で即クリア（演出の余韻を残して終了）
      this.endTimer = 1.6;
    }
    this.listener.hud();
    return pts;
  }

  activate(objId: number, ball: Ball | null, depth: number): void {
    const o = this.run.objects.find((x) => x.id === objId);
    if (!o || o.slot === STORAGE) return;
    const cdKey = ball && depth === 0 && perBallCooldown(o.kind) ? `${o.id}:${ball.id}` : `${o.id}`;
    if ((this.objCd.get(cdKey) ?? -1) > this.time) return;
    const cdMul = o.kind === "split" && this.run.character === "kuro" ? 0.5 : 1;
    // CR-015: アメジストで待ち時間が短くなる
    this.objCd.set(cdKey, this.time + cooldown(o.kind, o.level) * cdMul * gemCooldownMul(o.sockets));
    const pos = SLOTS[o.slot];
    const def = CATALOG[o.kind];
    const out = computeHit(o.kind, o.level, this.rng);
    // CR-015 / FNC-015: 嵌まった宝石の追加効果
    const gem = applyGems(out, o.sockets, ball !== null, this.rng);
    this.pulse.set(o.id, 1);
    if (o.kind === "coin" && this.run.character === "mike") out.money += 1;
    if (this.run.character === "shiro" && this.skillTime > 0) out.money += 1;
    if (this.kobanTime > 0 && this.rng() < kobanChance(subLevel(this.run.subSkills, "koban"))) out.money += 1;

    if (out.multAdd && ball) {
      ball.mult = Math.min(MAX_BALL_MULT, ball.mult + out.multAdd);
      this.fx.text(pos.x, pos.y + 20, `×${ball.mult.toFixed(1)}`, "#c4b5fd", 20);
      sound.play("multup", 0, ball.mult);
    }
    // コンボはボールの直接ヒットだけで加算（連鎖では増やさない）
    const pts = this.addScore(out.base, ball, pos.x, pos.y, depth === 0 && ball !== null);
    if (out.money) {
      this.run.money += out.money;
      this.run.stats.moneyEarned += out.money;
      this.fx.text(pos.x + 24, pos.y - 34, `+$${out.money}`, "#facc15", 20);
      this.fx.burst(pos.x, pos.y, "#facc15", 6 + Math.min(20, out.money * 3), 300, 3, 600);
      this.listener.hud();
    }
    // CR-026 / FNC-020: 発動したオブジェクトの種類ごとに点・回数・お金
    addObjectStat(this.run.objStats, o.kind, pts, out.money);
    const lite = this.world.balls.length > 60;
    this.fx.burst(pos.x, pos.y, def.color, Math.min(lite ? 10 : 40, 8 + pts / 8), 200 + Math.min(300, pts));
    if (!lite) this.fx.ring(pos.x, pos.y, def.color, def.radius + 18 + Math.min(40, pts / 10));
    // CR-010: ボールの倍率でヒット音が派手に、獲得ポイントの桁で段階的な音
    sound.play(SFX_BY_KIND[o.kind], this.combo, ball?.mult ?? 1);
    if (depth === 0) sound.score(pts);
    const big = Math.max(200, target(this.run) / 20);
    if (pts >= big) {
      this.fx.addShake(Math.min(14, (pts / big) * 3));
      this.fx.addHitStop(0.04);
    }
    if (this.combo > 0 && this.combo % 10 === 0 && depth === 0) {
      this.fx.text(221, 420, `${this.combo} COMBO!`, "#f0abfc", 36);
      this.fx.doFlash(0.2, "#f0abfc");
      this.listener.mascot("wow", t("m.combo", { n: this.combo }));
    }

    if (out.jackpot) {
      sound.play("jackpot");
      this.fx.text(pos.x, pos.y - 50, "JACKPOT!!", "#fde047", 42);
      this.fx.doFlash(0.6, "#fde047");
      this.fx.addShake(16);
      this.fx.addHitStop(0.12, true);
      for (let i = 0; i < 3; i++) this.fx.ring(pos.x, pos.y, "#fde047", 80 + i * 40, 6, 0.5 + i * 0.1);
      this.fx.burst(pos.x, pos.y, "#fde047", 80, 520, 4);
      this.listener.mascot("wow", t("m.jackpot"));
    }
    if (gem.sparkle.length && !lite) {
      for (const c of gem.sparkle) this.fx.burst(pos.x, pos.y, c, 6, 160, 2, 400);
    }
    if (out.special === "gem") this.dropGem(o, pos.x, pos.y);
    if (depth >= MAX_CHAIN_DEPTH) return;
    if (gem.again) {
      // エメラルド: 同じオブジェクトをもう一度（連鎖の深さ制限あり）
      this.fx.text(pos.x, pos.y - 40, "AGAIN!", GEMS.emerald.color, 22);
      this.objCd.delete(`${o.id}`);
      this.activate(o.id, ball, depth + 1);
    }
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

  /** CR-015: 宝石トイ。低確率で宝石を宝石袋へ（1 ラウンド上限あり） */
  private dropGem(toy: ObjectInstance, x: number, y: number): void {
    if (this.run.gemDropsThisRound >= GEMTOY_MAX_DROPS_PER_ROUND) return;
    if (this.rng() >= gemtoyDropChance(toy.level)) return;
    const g = addDroppedGem(this.run, rollGemKind(this.rng), rollGemRank(this.rng));
    this.run.gemDropsThisRound++;
    const color = GEMS[g.gem].color;
    this.fx.text(x, y - 56, "GEM!", color, 34);
    this.fx.burst(x, y, color, 50, 420, 3);
    for (let i = 0; i < 2; i++) this.fx.ring(x, y, color, 60 + i * 30, 5, 0.4 + i * 0.1);
    sound.play("jackpot");
    if (g.rank >= 4) {
      this.fx.doFlash(0.5, "#fde047");
      this.listener.mascot("wow", t("m.gemTreasure", { gem: gemName(g) }));
    } else {
      this.listener.mascot("happy", t("m.gemDrop", { gem: gemName(g) }));
    }
  }

  private bombRadius(): number {
    return BOMB_RADIUS * (this.run.character === "tora" ? 1.5 : 1);
  }

  private explode(o: ObjectInstance, depth: number): void {
    const p = SLOTS[o.slot];
    const R = this.bombRadius();
    this.fx.doFlash(0.45, "#fb923c");
    this.fx.addShake(14);
    this.fx.addHitStop(0.07, true);
    this.fx.ring(p.x, p.y, "#fdba74", R, 8, 0.45);
    this.fx.ring(p.x, p.y, "#fff7ed", R * 0.6, 4, 0.3);
    this.fx.burst(p.x, p.y, "#fb923c", 60, 480, 4);
    this.fx.burst(p.x, p.y, "#fef3c7", 30, 300, 2);
    for (const b of this.world.balls) {
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      if (d < R && d > 1 && !b.onPlunger) {
        b.vx += ((b.x - p.x) / d) * 500;
        b.vy += ((b.y - p.y) / d) * 500;
      }
    }
    for (const other of placed(this.run)) {
      if (other.id === o.id) continue;
      const q = SLOTS[other.slot];
      if (Math.hypot(q.x - p.x, q.y - p.y) <= R) this.activate(other.id, null, depth + 1);
    }
  }

  private zap(o: ObjectInstance, ball: Ball | null, depth: number): void {
    const p = SLOTS[o.slot];
    const others = placed(this.run).filter((x) => x.id !== o.id);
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
    // CR-001 / CR-030: 上限は施設「ボール上限アップ」の Lv で決まる
    if (this.world.balls.length >= this.ballCap()) return;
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
    if (this.world.balls.length % 10 === 0) {
      this.fx.text(221, 460, `${this.world.balls.length} BALLS!!`, "#fca5a5", 38);
      this.listener.mascot("wow", t("m.balls", { n: this.world.balls.length }));
    }
  }

  private endRound(timeUp: boolean): void {
    const s = this.run;
    const tgt = target(s);
    const cleared = !timeUp && s.score >= tgt;
    this.endTimer = -1;
    if (s.score > s.stats.bestRoundScore) s.stats.bestRoundScore = s.score;
    if (cleared) {
      const cap = interestCap(s);
      const intr = interest(s.money, cap);
      const ballBonus = s.ballsLeft * LEFTOVER_BALL_BONUS;
      const reward = clearReward(s.money, cap) + ballBonus;
      s.money += reward;
      s.stats.moneyEarned += reward;
      this.phase = "result";
      sound.play("clear");
      this.listener.mascot("happy", t("m.clear", { n: s.round }));
      this.listener.roundEnd({
        cleared,
        timeUp,
        score: s.score,
        target: tgt,
        reward,
        interest: intr,
        ballBonus,
        newRecord: false,
      });
    } else {
      this.phase = "gameover";
      this.world.balls = [];
      sound.play(timeUp ? "timeup" : "gameover");
      const newRecord = submitBest({ round: s.round, totalScore: s.totalScore, character: s.character });
      const record: RunRecord = {
        version: "v2",
        character: s.character,
        round: s.round,
        totalScore: s.totalScore,
        ...s.stats,
        playSec: Math.floor(s.stats.playSec),
        endedAt: Date.now(),
      };
      const ranks = saveRun(record);
      this.listener.mascot("sad", t(timeUp ? "m.timeout" : "m.fail"));
      this.listener.roundEnd({
        cleared,
        timeUp,
        score: s.score,
        target: tgt,
        reward: 0,
        interest: 0,
        ballBonus: 0,
        newRecord,
        record,
        ranks,
      });
    }
    this.listener.hud();
  }

  /** E2E / デバッグ用: 目標到達扱い（または未達）でラウンドを終える */
  debugForceEnd(clear: boolean): void {
    if (this.phase !== "play") return;
    if (clear) this.run.score = Math.max(this.run.score, target(this.run));
    this.world.balls = [];
    this.run.ballsLeft = 0;
    this.endRound(false);
  }

  /** E2E / デバッグ用: 指定ラウンドから始め直す */
  debugJumpRound(round: number): void {
    this.run.round = round;
    this.run.score = 0;
    this.run.ballsLeft = this.run.ballsPerRound;
    this.startRound();
  }
}
