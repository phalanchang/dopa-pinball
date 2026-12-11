// FNC-001 物理ワールド（ボール・フリッパー・壁・オブジェクト）
import type { ObjectKind } from "../game/catalog";
import {
  FAN_ZONES,
  type FacilityLevels,
  KICKER_POS,
  LIFT_EXIT,
  LIFT_ZONE,
  fanForce,
  kickerCooldown,
  liftWait,
  noFacilities,
} from "../game/facilities";
import {
  BALL_R,
  DRAIN_Y,
  FLIPPERS,
  type FlipperDef,
  LANE_X,
  PLUNGER_POS,
  type Seg,
  buildWalls,
} from "../game/table";
import { type Body, applyKick, circleVsCapsule, circleVsPoint, closestOnSegment, resolve } from "./collide";

export const GRAVITY = 1500;
export const SUBSTEPS = 8;
/** 衝突のグリッド（ボール同士）のセル幅 */
const CELL = 24;
const MAX_SPEED = 2600;
const FLIP_UP_SPEED = 28;
const FLIP_DOWN_SPEED = 14;

export interface Ball extends Body {
  id: number;
  mult: number;
  onPlunger: boolean;
  /** プランジャーから一度も発射していない（発射時に残りボールを消費する） */
  fresh: boolean;
  trail: { x: number; y: number }[];
  stillTime: number;
  /** ボールリフト用: 最後にオブジェクトへ当たってからの秒数 */
  liftTime: number;
  /** ファンの再発動までの秒数 */
  fanCd: number;
  /** CR-018 分身（分裂・スキルで増えたボール）。プランジャーから出た球は false */
  clone: boolean;
}

export interface Flipper extends FlipperDef {
  angle: number;
  angVel: number;
  pressed: boolean;
}

export interface Collider {
  objId: number;
  kind: ObjectKind;
  x: number;
  y: number;
  r: number;
}

export type PhysEvent =
  | { type: "object"; ballId: number; objId: number; speed: number }
  | { type: "wall"; speed: number; x: number; y: number }
  | { type: "sling"; ballId: number; x: number; y: number }
  | { type: "flipper"; speed: number; x: number; y: number }
  | { type: "drain"; ballId: number }
  | { type: "lift"; x: number; y: number; tx: number; ty: number }
  | { type: "kicker"; x: number; y: number }
  | { type: "fan"; x: number; y: number };

const BOUNCE: Record<ObjectKind, { e: number; kick: number }> = {
  peg: { e: 0.6, kick: 0 },
  bumper: { e: 0.9, kick: 680 },
  coin: { e: 0.8, kick: 480 },
  mult: { e: 0.7, kick: 0 },
  lucky: { e: 0.7, kick: 300 },
  bomb: { e: 0.7, kick: 420 },
  zap: { e: 0.7, kick: 300 },
  split: { e: 0.7, kick: 300 },
  gemtoy: { e: 0.8, kick: 420 },
};

export class World {
  balls: Ball[] = [];
  flippers: Flipper[] = FLIPPERS.map((f) => ({ ...f, angle: f.rest, angVel: 0, pressed: false }));
  walls: Seg[] = buildWalls();
  colliders: Collider[] = [];
  facilities: FacilityLevels = noFacilities();
  /** センターキッカーの再起動までの秒数（0 以下で待機中） */
  kickerCd = 0;
  private nextBallId = 1;

  spawnOnPlunger(): Ball {
    const b = this.makeBall(PLUNGER_POS.x, PLUNGER_POS.y, 0, 0);
    b.onPlunger = true;
    b.fresh = true;
    this.balls.push(b);
    return b;
  }

  spawnAt(x: number, y: number, vx: number, vy: number, mult = 1): Ball {
    const b = this.makeBall(x, y, vx, vy);
    b.mult = mult;
    b.clone = true;
    this.balls.push(b);
    return b;
  }

  private makeBall(x: number, y: number, vx: number, vy: number): Ball {
    return {
      id: this.nextBallId++,
      x,
      y,
      vx,
      vy,
      r: BALL_R,
      mult: 1,
      onPlunger: false,
      fresh: false,
      trail: [],
      stillTime: 0,
      liftTime: 0,
      fanCd: 0,
      clone: false,
    };
  }

  plungerBall(): Ball | undefined {
    return this.balls.find((b) => b.onPlunger);
  }

  /** power 0..1。発射したボールを返す */
  launch(power: number): Ball | undefined {
    const b = this.plungerBall();
    if (!b) return undefined;
    b.onPlunger = false;
    b.vx = 0;
    b.vy = -(1150 + 1250 * Math.max(0, Math.min(1, power)));
    return b;
  }

  step(dt: number): PhysEvent[] {
    const events: PhysEvent[] = [];
    // ボールが多いときはサブステップを減らして負荷を抑える（速度上限 2600 でも 1 サブステップ < ボール半径）
    const n = this.balls.length;
    const sub = n > 150 ? 4 : n > 60 ? 5 : SUBSTEPS;
    const h = dt / sub;
    this.kickerCd -= dt;
    for (let s = 0; s < sub; s++) {
      this.stepFlippers(h);
      for (const b of this.balls) {
        if (b.onPlunger) continue;
        this.integrate(b, h);
        this.collideWalls(b, events);
        this.collideFlippers(b, events);
        this.collideObjects(b, events);
        this.collideKicker(b, events);
      }
      this.collideBalls();
    }
    for (const b of this.balls) this.postStep(b, dt, events);
    this.balls = this.balls.filter((b) => b.y < DRAIN_Y);
    return events;
  }

  private stepFlippers(h: number): void {
    for (const f of this.flippers) {
      const target = f.pressed ? f.up : f.rest;
      const dir = Math.sign(target - f.angle);
      const speed = f.pressed ? FLIP_UP_SPEED : FLIP_DOWN_SPEED;
      const prev = f.angle;
      const stepA = speed * h;
      f.angle = Math.abs(target - f.angle) <= stepA ? target : f.angle + dir * stepA;
      f.angVel = (f.angle - prev) / h;
    }
  }

  private integrate(b: Ball, h: number): void {
    b.vy += GRAVITY * h;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > MAX_SPEED) {
      b.vx *= MAX_SPEED / sp;
      b.vy *= MAX_SPEED / sp;
    }
    b.x += b.vx * h;
    b.y += b.vy * h;
  }

  private collideWalls(b: Ball, events: PhysEvent[]): void {
    for (const w of this.walls) {
      const c = circleVsCapsule(b, w.ax, w.ay, w.bx, w.by, w.r);
      if (!c) continue;
      const vn = resolve(b, c, w.e);
      if (w.kick && vn > 60) {
        applyKick(b, c, w.kick);
        events.push({ type: "sling", ballId: b.id, x: c.cx, y: c.cy });
      } else if (vn > 250) {
        events.push({ type: "wall", speed: vn, x: c.cx, y: c.cy });
      }
    }
  }

  flipperTip(f: Flipper): { x: number; y: number } {
    return { x: f.px + Math.cos(f.angle) * f.len, y: f.py + Math.sin(f.angle) * f.len };
  }

  private collideFlippers(b: Ball, events: PhysEvent[]): void {
    for (const f of this.flippers) {
      const tip = this.flipperTip(f);
      const cp = closestOnSegment(b.x, b.y, f.px, f.py, tip.x, tip.y);
      // 根元が太く先端が細いテーパー形状
      const sr = 11 - 5 * cp.t;
      const c = circleVsPoint(b, cp.x, cp.y, sr);
      if (!c) continue;
      const rx = c.cx - f.px;
      const ry = c.cy - f.py;
      const svx = -f.angVel * ry;
      const svy = f.angVel * rx;
      const vn = resolve(b, c, 0.3, svx, svy, 0.01);
      if (vn > 300) events.push({ type: "flipper", speed: vn, x: c.cx, y: c.cy });
    }
  }

  private collideObjects(b: Ball, events: PhysEvent[]): void {
    for (const o of this.colliders) {
      const c = circleVsPoint(b, o.x, o.y, o.r);
      if (!c) continue;
      const bounce = BOUNCE[o.kind];
      const vn = resolve(b, c, bounce.e);
      if (vn <= 0) continue;
      if (bounce.kick) applyKick(b, c, bounce.kick);
      b.liftTime = 0;
      events.push({ type: "object", ballId: b.id, objId: o.objId, speed: vn });
    }
  }

  kickerReady(): boolean {
    return this.facilities.kicker > 0 && this.kickerCd <= 0;
  }

  private collideKicker(b: Ball, events: PhysEvent[]): void {
    if (!this.kickerReady()) return;
    const c = circleVsPoint(b, KICKER_POS.x, KICKER_POS.y, KICKER_POS.r);
    if (!c) return;
    resolve(b, c, 0.5);
    b.vx = (Math.random() - 0.5) * 500;
    b.vy = -1500 - Math.random() * 300;
    this.kickerCd = kickerCooldown(this.facilities.kicker);
    events.push({ type: "kicker", x: KICKER_POS.x, y: KICKER_POS.y });
  }

  private collideBalls(): void {
    const bs = this.balls;
    if (bs.length < 16) {
      for (let i = 0; i < bs.length; i++) {
        for (let j = i + 1; j < bs.length; j++) this.collidePair(bs[i], bs[j]);
      }
      return;
    }
    // 多数ボール: 空間グリッドで近いものだけ判定
    const grid = new Map<number, Ball[]>();
    for (const b of bs) {
      if (b.onPlunger) continue;
      const key = Math.floor(b.x / CELL) * 1000 + Math.floor(b.y / CELL);
      const cell = grid.get(key);
      if (cell) cell.push(b);
      else grid.set(key, [b]);
    }
    for (const [key, cell] of grid) {
      const cx = Math.floor(key / 1000);
      const cy = key - cx * 1000;
      for (let i = 0; i < cell.length; i++) {
        for (let j = i + 1; j < cell.length; j++) this.collidePair(cell[i], cell[j]);
      }
      // 右・下・右下・左下の隣接セル（重複しない向きだけ）
      for (const [ox, oy] of [
        [1, 0],
        [0, 1],
        [1, 1],
        [-1, 1],
      ]) {
        const other = grid.get((cx + ox) * 1000 + (cy + oy));
        if (!other) continue;
        for (const a of cell) for (const b of other) this.collidePair(a, b);
      }
    }
  }

  private collidePair(a: Ball, b: Ball): void {
    if (a.onPlunger || b.onPlunger) return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const rr = a.r + b.r;
    if (d >= rr || d < 1e-6) return;
    const nx = dx / d;
    const ny = dy / d;
    const push = (rr - d) / 2;
    a.x -= nx * push;
    a.y -= ny * push;
    b.x += nx * push;
    b.y += ny * push;
    const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (rv < 0) {
      const imp = -rv * 0.95;
      a.vx -= nx * imp;
      a.vy -= ny * imp;
      b.vx += nx * imp;
      b.vy += ny * imp;
    }
  }

  private postStep(b: Ball, dt: number, events: PhysEvent[]): void {
    if (b.onPlunger) {
      b.x = PLUNGER_POS.x;
      b.y = PLUNGER_POS.y;
      b.trail.length = 0;
      return;
    }
    b.trail.push({ x: b.x, y: b.y });
    const trailMax = this.balls.length > 50 ? 5 : 14;
    while (b.trail.length > trailMax) b.trail.shift();
    const sp = Math.hypot(b.vx, b.vy);
    // 発射レーンに戻ってきたら再装填。すでに待機中のボールがいれば自動で打ち直す（重なり防止）
    if (b.x > LANE_X && b.y > PLUNGER_POS.y - 30 && sp < 60) {
      if (this.balls.some((o) => o !== b && o.onPlunger)) {
        b.vx = 0;
        b.vy = -2100;
        return;
      }
      b.onPlunger = true;
      b.vx = 0;
      b.vy = 0;
      return;
    }
    // 引っかかり救済（上げたフリッパーでの保持は許す）
    b.stillTime = sp < 12 ? b.stillTime + dt : 0;
    const cradled = this.flippers.some((f) => f.pressed && Math.hypot(b.x - f.px, b.y - f.py) < f.len + 20);
    if (b.stillTime > 1.5 && !cradled) {
      b.vx = (Math.random() - 0.5) * 300;
      b.vy = -250;
      b.stillTime = 0;
    }
    // CR-004 上昇気流ファン: 壁際を落ちてくるボールを内側・上向きに吹き返す（浮いたまま止まらないよう一回ごと）
    const fan = this.facilities.fan;
    b.fanCd -= dt;
    if (fan > 0 && b.vy > 150 && b.fanCd <= 0) {
      FAN_ZONES.forEach((fz, i) => {
        if (b.x > fz.x0 && b.x < fz.x1 && b.y > fz.y0 && b.y < fz.y1) {
          b.vy = -fanForce(fan);
          b.vx = (i === 0 ? 1 : -1) * (300 + 60 * fan);
          b.fanCd = 0.4;
          events.push({ type: "fan", x: b.x, y: b.y });
        }
      });
    }
    // CR-004 ボールリフト: しばらくオブジェクトに当たっていないボールが下の方にいたら、盤面上部へワープさせる
    // （その場で打ち上げるとインレーンでスリングの角に当たって戻ることがあるため、障害物に左右されないワープにした）
    b.liftTime += dt;
    const lift = this.facilities.lift;
    const z = LIFT_ZONE;
    const inZone = b.x > z.x0 && b.x < z.x1 && b.y > z.y0 && b.y < z.y1;
    if (lift > 0 && !cradled && inZone && b.vy > -400 && b.liftTime >= liftWait(lift)) {
      b.liftTime = 0;
      const fromX = b.x;
      const fromY = b.y;
      b.x = LIFT_EXIT.x + (Math.random() - 0.5) * 60;
      b.y = LIFT_EXIT.y;
      b.vx = (Math.random() - 0.5) * 500;
      b.vy = 150;
      b.trail.length = 0;
      events.push({ type: "lift", x: fromX, y: fromY, tx: b.x, ty: b.y });
    }
    if (b.y >= DRAIN_Y) events.push({ type: "drain", ballId: b.id });
  }
}
