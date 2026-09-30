import { describe, expect, it } from "vitest";
import { LANE_X, SLOTS } from "../../src/game/table";
import { circleVsCapsule, closestOnSegment, resolve } from "../../src/physics/collide";
import { World } from "../../src/physics/world";

describe("衝突演算（FNC-001）", () => {
  it("線分上の最近点", () => {
    expect(closestOnSegment(5, 5, 0, 0, 10, 0)).toMatchObject({ x: 5, y: 0, t: 0.5 });
    expect(closestOnSegment(-5, 5, 0, 0, 10, 0)).toMatchObject({ x: 0, y: 0, t: 0 });
  });

  it("床に落ちるボールは反射して上向きになる", () => {
    const b = { x: 0, y: -5, vx: 0, vy: 500, r: 9 };
    const c = circleVsCapsule(b, -50, 0, 50, 0, 2);
    expect(c).not.toBeNull();
    if (!c) return;
    const vn = resolve(b, c, 0.5);
    expect(vn).toBeCloseTo(500);
    expect(b.vy).toBeCloseTo(-250);
    expect(b.y).toBeCloseTo(-11);
  });
});

describe("ワールド（REQ-001）", () => {
  it("フルパワー発射でレーンを上がり盤面に入る", () => {
    const w = new World();
    w.spawnOnPlunger();
    w.launch(1);
    let entered = false;
    for (let i = 0; i < 240 && !entered; i++) {
      w.step(1 / 120);
      const b = w.balls[0];
      if (b && b.x < LANE_X - 10) entered = true;
    }
    expect(entered).toBe(true);
  });

  it("高速ボールでも壁をすり抜けない", () => {
    const w = new World();
    // 左壁へ横から高速で突っ込ませる
    w.spawnAt(60, 400, -2600, 0);
    for (let i = 0; i < 30; i++) w.step(1 / 120);
    for (const b of w.balls) expect(b.x).toBeGreaterThan(6);
  });

  it("フリッパーを上げるとボールが打ち返される", () => {
    const w = new World();
    // 左フリッパーの先端付近に落とす
    const f = w.flippers[0];
    const tip = w.flipperTip(f);
    w.spawnAt((f.px + tip.x) / 2 + 10, f.py - 40, 0, 0);
    for (let i = 0; i < 20; i++) w.step(1 / 120);
    f.pressed = true;
    let maxUp = 0;
    for (let i = 0; i < 30; i++) {
      w.step(1 / 120);
      const b = w.balls[0];
      if (b) maxUp = Math.max(maxUp, -b.vy);
    }
    expect(maxUp).toBeGreaterThan(600);
  });

  it("フリッパー間に落ちたボールはドレインする", () => {
    const w = new World();
    w.spawnAt(221, 650, 0, 0);
    const events = [];
    for (let i = 0; i < 240; i++) events.push(...w.step(1 / 120));
    expect(events.some((e) => e.type === "drain")).toBe(true);
    expect(w.balls).toHaveLength(0);
  });

  it("バンパーに当たるとイベントが出て弾かれる", () => {
    const w = new World();
    const s = SLOTS[0];
    w.colliders = [{ objId: 1, kind: "bumper", x: s.x, y: s.y, r: 22 }];
    w.spawnAt(s.x, s.y - 60, 0, 0);
    const events = [];
    for (let i = 0; i < 60; i++) events.push(...w.step(1 / 120));
    expect(events.some((e) => e.type === "object" && e.objId === 1)).toBe(true);
  });
});
