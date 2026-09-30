// FNC-001 物理ワールド（ボール・フリッパー・壁・オブジェクト）
import type { ObjectKind } from "../game/catalog";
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
  | { type: "drain"; ballId: number };

const BOUNCE: Record<ObjectKind, { e: number; kick: number }> = {
  peg: { e: 0.6, kick: 0 },
  bumper: { e: 0.9, kick: 680 },
  coin: { e: 0.8, kick: 480 },
  mult: { e: 0.7, kick: 0 },
  lucky: { e: 0.7, kick: 300 },
  bomb: { e: 0.7, kick: 420 },
  zap: { e: 0.7, kick: 300 },
  split: { e: 0.7, kick: 300 },
};

export class World {
  balls: Ball[] = [];
  flippers: Flipper[] = FLIPPERS.map((f) => ({ ...f, angle: f.rest, angVel: 0, pressed: false }));
  walls: Seg[] = buildWalls();
  colliders: Collider[] = [];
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
    const h = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) {
      this.stepFlippers(h);
      for (const b of this.balls) {
        if (b.onPlunger) continue;
        this.integrate(b, h);
        this.collideWalls(b, events);
        this.collideFlippers(b, events);
        this.collideObjects(b, events);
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
      events.push({ type: "object", ballId: b.id, objId: o.objId, speed: vn });
    }
  }

  private collideBalls(): void {
    const bs = this.balls;
    for (let i = 0; i < bs.length; i++) {
      for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i];
        const b = bs[j];
        if (a.onPlunger || b.onPlunger) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const rr = a.r + b.r;
        if (d >= rr || d < 1e-6) continue;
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
    if (b.trail.length > 14) b.trail.shift();
    const sp = Math.hypot(b.vx, b.vy);
    // 発射レーンに戻ってきたら再装填
    if (b.x > LANE_X && b.y > PLUNGER_POS.y - 30 && sp < 60) {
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
    if (b.y >= DRAIN_Y) events.push({ type: "drain", ballId: b.id });
  }
}
