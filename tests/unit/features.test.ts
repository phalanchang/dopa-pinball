// CR-001〜007 の機能テスト
import { describe, expect, it } from "vitest";
import { luckyChance } from "../../src/game/catalog";
import {
  BASE_BALL_CAP,
  FACILITY_MAX_LEVEL,
  KICKER_POS,
  LIFT_EXIT,
  ballCapOf,
  ballCapWith,
  facilityCost,
  overdriveCost,
} from "../../src/game/facilities";
import { Game } from "../../src/game/game";
import { makeRng } from "../../src/game/rng";
import { SAFETY_MAX_BALLS, TIME_LIMIT_SEC, interest, timeLimit } from "../../src/game/rules";
import {
  STORAGE,
  buyAutoFlipper,
  buyAutoSkill,
  buyFacility,
  buyOverdrive,
  facilityPrice,
  itemPrice,
  moveObject,
  newRun,
  openShop,
  placed,
  setOverdrive,
  stored,
} from "../../src/game/state";
import { World } from "../../src/physics/world";

const quiet = () => new Game({ hud() {}, roundEnd() {}, mascot() {} });

describe("CR-002 配置（REQ-009）", () => {
  it("空きスロットへ移動 / 占有スロットへは入れ替え / 倉庫へ外す / 倉庫から付ける", () => {
    const s = newRun(20);
    const [a, b] = s.objects;
    const free = 15;
    expect(moveObject(s, a.id, free).ok).toBe(true);
    expect(a.slot).toBe(free);
    const bSlot = b.slot;
    expect(moveObject(s, a.id, bSlot).ok).toBe(true);
    expect(a.slot).toBe(bSlot);
    expect(b.slot).toBe(free);
    a.level = 7;
    expect(moveObject(s, a.id, STORAGE).ok).toBe(true);
    expect(stored(s)).toEqual([a]);
    expect(a.level).toBe(7);
    // 倉庫から占有スロットへ → 相手が倉庫へ
    expect(moveObject(s, a.id, b.slot).ok).toBe(true);
    expect(b.slot).toBe(STORAGE);
    expect(new Set(placed(s).map((o) => o.slot)).size).toBe(placed(s).length);
  });

  it("盤面の外には置けない", () => {
    const s = newRun(20);
    expect(moveObject(s, s.objects[0].id, 99).ok).toBe(false);
  });

  it("倉庫のオブジェクトは当たり判定に入らない", () => {
    const g = quiet();
    g.newGame("mike");
    const o = g.run.objects[0];
    moveObject(g.run, o.id, STORAGE);
    g.syncColliders();
    expect(g.world.colliders.some((c) => c.objId === o.id)).toBe(false);
  });
});

describe("CR-003 レベル（REQ-010）", () => {
  it("ラッキー7 の確率は 100% を超えない", () => {
    expect(luckyChance(1)).toBeCloseTo(0.1);
    expect(luckyChance(30)).toBeLessThan(1);
    expect(luckyChance(30)).toBeGreaterThan(0.95);
  });
});

describe("CR-004 施設（REQ-011）", () => {
  it("建設と強化にお金がかかり、最大 Lv5", () => {
    const s = newRun(20);
    s.money = 1e6;
    for (let i = 0; i < 5; i++) expect(buyFacility(s, "lift").ok).toBe(true);
    expect(s.facilities.lift).toBe(5);
    expect(buyFacility(s, "lift").ok).toBe(false);
    s.money = 0;
    expect(buyFacility(s, "fan")).toEqual({ ok: false, reason: "お金が足りない" });
    expect(facilityCost("fan", 1)).toBeGreaterThan(facilityCost("fan", 0));
  });

  it("ボールリフト: しばらくオブジェクトに当たっていないボールが下の方にいたら打ち上げる", () => {
    const w = new World();
    w.facilities.lift = 5;
    // 左インレーンガイドの上に置く（長くオブジェクトに当たっていない扱い）
    const b = w.spawnAt(60, 630, 0, 0);
    b.liftTime = 10;
    const events = [];
    let minY = 1e9;
    for (let i = 0; i < 360; i++) {
      events.push(...w.step(1 / 120));
      if (w.balls[0]) minY = Math.min(minY, w.balls[0].y);
    }
    expect(events.some((e) => e.type === "lift")).toBe(true);
    // 盤面上部（ワープ先）へ移る
    expect(minY).toBeLessThan(LIFT_EXIT.y + 30);
  });

  it("上昇気流ファン: 壁際を落ちるボールを内側・上へ吹き返す", () => {
    const w = new World();
    w.facilities.fan = 1;
    const b = w.spawnAt(30, 400, 0, 300);
    const events = w.step(1 / 120);
    expect(events.some((e) => e.type === "fan")).toBe(true);
    expect(b.vy).toBeLessThan(0);
    expect(b.vx).toBeGreaterThan(0);
    // 直後は再発動しない（浮いたまま止まるのを防ぐ）
    b.vy = 300;
    expect(w.step(1 / 120).some((e) => e.type === "fan")).toBe(false);
    // ファンなしなら何も起きない
    const w0 = new World();
    const b0 = w0.spawnAt(30, 400, 0, 300);
    w0.step(1 / 120);
    expect(b0.vy).toBeGreaterThan(0);
  });

  it("センターキッカー: フリッパー間に落ちるボールを跳ね上げ、クールダウン中は素通り", () => {
    const w = new World();
    w.facilities.kicker = 1;
    w.spawnAt(KICKER_POS.x, 690, 0, 0);
    const events = [];
    for (let i = 0; i < 60; i++) events.push(...w.step(1 / 120));
    expect(events.some((e) => e.type === "kicker")).toBe(true);
    expect(w.kickerReady()).toBe(false);
  });
});

describe("CR-005 オートフリッパー（REQ-012）", () => {
  it("$20 で一度だけ解放できる", () => {
    const s = newRun(20);
    s.money = 30;
    expect(buyAutoFlipper(s).ok).toBe(true);
    expect(s.money).toBe(10);
    expect(buyAutoFlipper(s).ok).toBe(false);
  });

  it("ON ならボールが近づいたとき自動でフリッパーが上がる／未解放では上がらない", () => {
    const g = quiet();
    g.newGame("mike");
    expect(g.toggleAuto()).toBe(false);
    const f = g.world.flippers[0];
    const drop = () => {
      g.world.balls = [];
      g.world.spawnAt(f.px + 30, f.py - 60, 0, 100);
      let up = false;
      for (let i = 0; i < 60; i++) {
        g.update(1 / 120);
        if (f.pressed) up = true;
      }
      return up;
    };
    expect(drop()).toBe(false);
    g.run.autoFlipperOwned = true;
    expect(g.toggleAuto()).toBe(true);
    expect(drop()).toBe(true);
  });
});

describe("CR-013 オートスキル（REQ-019）", () => {
  it("$25 で一度だけ解放できる（シロは 20% 引きの $20）", () => {
    const s = newRun(20);
    s.money = 30;
    expect(buyAutoSkill(s).ok).toBe(true);
    expect(s.money).toBe(5);
    expect(buyAutoSkill(s).ok).toBe(false);
    const w = newRun(20, "shiro");
    w.money = 20;
    expect(buyAutoSkill(w).ok).toBe(true);
    expect(w.money).toBe(0);
  });

  it("ON・満タンでも発射待ちだけなら撃たず、打ち出したボールがあれば自動で撃つ", () => {
    const g = quiet();
    g.newGame("mike");
    g.run.autoSkillOwned = true;
    expect(g.toggleAutoSkill()).toBe(true);
    g.skillCharge = 1;
    g.update(1 / 120);
    expect(g.skillTime).toBe(0);
    expect(g.skillCharge).toBe(1);
    g.world.spawnAt(220, 300, 0, 0);
    g.update(1 / 120);
    expect(g.skillTime).toBeGreaterThan(0);
    expect(g.skillCharge).toBe(0);
  });

  it("未解放・OFF では自動で撃たない（手動は効く）", () => {
    const g = quiet();
    g.newGame("mike");
    g.world.spawnAt(220, 300, 0, 0);
    g.skillCharge = 1;
    g.update(1 / 120);
    expect(g.skillCharge).toBe(1);
    expect(g.toggleAutoSkill()).toBe(false);
    g.run.autoSkillOwned = true;
    g.update(1 / 120);
    expect(g.skillCharge).toBe(1);
    expect(g.useSkill()).toBe(true);
  });

  it("トラ: 配置オブジェクトが無いとメテオを自動で撃たない", () => {
    const g = quiet();
    g.newGame("tora");
    g.run.autoSkillOwned = true;
    g.toggleAutoSkill();
    for (const o of g.run.objects) o.slot = STORAGE;
    g.syncColliders();
    g.world.spawnAt(220, 300, 0, 0);
    g.skillCharge = 1;
    g.update(1 / 120);
    expect(g.skillCharge).toBe(1);
  });
});

describe("CR-006 キャラクターとスキル（REQ-013）", () => {
  it("ゲージが満タンになるまで発動できない", () => {
    const g = quiet();
    g.newGame("kuro");
    expect(g.useSkill()).toBe(false);
    g.skillCharge = 1;
    const before = g.world.balls.length;
    expect(g.useSkill()).toBe(true);
    expect(g.world.balls.length).toBe(before + 8);
    expect(g.skillCharge).toBe(0);
  });

  it("ミケ: フィーバー中は得点 ×3、コインのお金 +1", () => {
    const g = quiet();
    g.newGame("mike");
    g.rng = makeRng(1);
    const coin = g.run.objects.find((o) => o.kind === "coin");
    if (!coin) throw new Error("coin がない");
    g.activate(coin.id, null, 1);
    expect(g.run.money).toBe(2);
    const bumper = g.run.objects.find((o) => o.kind === "bumper");
    if (!bumper) throw new Error("bumper がない");
    const s0 = g.run.score;
    g.activate(bumper.id, null, 1);
    const normal = g.run.score - s0;
    g.skillCharge = 1;
    g.useSkill();
    g.time += 1;
    const s1 = g.run.score;
    g.activate(bumper.id, null, 1);
    expect(g.run.score - s1).toBe(normal * 3);
  });

  it("シロ: ショップ 20% 引き・利子上限 10", () => {
    const s = newRun(20, "shiro");
    openShop(s, makeRng(2));
    const it0 = s.shop.items[0];
    const normal = newRun(20, "mike");
    expect(itemPrice(s, it0)).toBeLessThanOrEqual(itemPrice(normal, it0));
    expect(facilityPrice(s, "kicker")).toBe(Math.ceil(facilityPrice(normal, "kicker") * 0.8));
    expect(interest(1000, 10)).toBe(10);
  });

  it("トラ: メテオで盤上のオブジェクトが全部発動する", () => {
    const g = quiet();
    g.newGame("tora");
    g.skillCharge = 1;
    g.useSkill();
    expect(g.pulse.size).toBe(placed(g.run).length);
    expect(g.run.score).toBeGreaterThan(0);
  });
});

describe("CR-007 制限時間（REQ-014）", () => {
  it("ラウンド 10 から 60 秒", () => {
    expect(timeLimit(9)).toBeNull();
    expect(timeLimit(10)).toBe(TIME_LIMIT_SEC);
    expect(timeLimit(25)).toBe(60);
  });

  it("時間切れで目標未達ならゲームオーバー（TIME UP）", () => {
    let result: { timeUp: boolean; cleared: boolean } | null = null;
    const g = new Game({
      hud() {},
      mascot() {},
      roundEnd: (r) => {
        result = r;
      },
    });
    g.newGame("mike");
    g.debugJumpRound(10);
    expect(g.timeLeft).toBe(60);
    for (let i = 0; i < 61 * 120 && g.phase === "play"; i++) {
      g.world.balls = g.world.balls.filter((b) => b.onPlunger); // 得点させない
      g.update(1 / 120);
    }
    expect(g.phase).toBe("gameover");
    expect(result).toMatchObject({ timeUp: true, cleared: false });
  });

  it("ラウンド 9 までは時間で終わらない", () => {
    const g = quiet();
    g.newGame("mike");
    g.debugJumpRound(9);
    expect(g.timeLeft).toBeNull();
    for (let i = 0; i < 70 * 120; i++) g.update(1 / 120);
    expect(g.phase).toBe("play");
  });
});

describe("CR-001 ボール上限の撤廃（REQ-008）", () => {
  it("6 個を超えて分裂し、施設なしでは上限 200 個で止まる（CR-030）", () => {
    const g = quiet();
    g.newGame("kuro");
    const split = g.run.objects[0];
    split.kind = "split";
    split.level = 30;
    g.syncColliders();
    for (let i = 0; i < 400; i++) {
      g.time += 1;
      g.activate(split.id, null, 0);
    }
    expect(g.world.balls.length).toBe(BASE_BALL_CAP);
  });

  it("CR-030: ボール上限アップ Lv で 100 個ずつ増え、Lv5 で 700 個（OD なし）", () => {
    expect([0, 1, 2, 3, 4, 5].map(ballCapOf)).toEqual([200, 300, 400, 500, 600, 700]);
    expect(ballCapOf(FACILITY_MAX_LEVEL)).toBe(700);
    const g = quiet();
    g.newGame("kuro");
    g.run.facilities.ballcap = 5;
    const split = g.run.objects[0];
    split.kind = "split";
    split.level = 30;
    g.syncColliders();
    for (let i = 0; i < 900; i++) {
      g.time += 1;
      g.activate(split.id, null, 0);
    }
    expect(g.world.balls.length).toBe(700);
  });

  it("CR-030: ボール上限アップは施設タブで建設・強化できる（$20 × 1.8^Lv）", () => {
    const s = newRun(20);
    s.money = 10_000;
    expect(facilityCost("ballcap", 0)).toBe(20);
    expect(buyFacility(s, "ballcap").ok).toBe(true);
    expect(s.facilities.ballcap).toBe(1);
  });

  it("CR-030 オーバードライブ: 上限アップ Lv5 が条件、OD1〜5 で 800〜1200 個（$300 × 1.5^Lv）", () => {
    const s = newRun(20);
    s.money = 1e6;
    expect(buyOverdrive(s)).toEqual({ ok: false, reason: "ボール上限アップ Lv5 が必要" });
    s.facilities.ballcap = 5;
    expect([0, 1, 2, 3, 4].map(overdriveCost)).toEqual([300, 450, 675, 1013, 1519]);
    for (let i = 0; i < 5; i++) expect(buyOverdrive(s).ok).toBe(true);
    expect(buyOverdrive(s).ok).toBe(false);
    expect(s.overdrive).toEqual({ owned: 5, active: 5 });
    expect([0, 1, 2, 3, 4, 5].map((od) => ballCapWith(5, od))).toEqual([700, 800, 900, 1000, 1100, 1200]);
    expect(ballCapWith(4, 5)).toBe(600);
    expect(ballCapWith(5, 5)).toBe(SAFETY_MAX_BALLS);
  });

  it("CR-030 オーバードライブは自分で下げ・上げできる（0〜買った Lv、無料）", () => {
    const g = quiet();
    g.newGame("kuro");
    g.run.facilities.ballcap = 5;
    g.run.overdrive = { owned: 3, active: 3 };
    expect(g.ballCap()).toBe(1000);
    const money = g.run.money;
    setOverdrive(g.run, 1);
    expect(g.ballCap()).toBe(800);
    setOverdrive(g.run, -2);
    expect(g.run.overdrive.active).toBe(0);
    expect(g.ballCap()).toBe(700);
    setOverdrive(g.run, 9);
    expect(g.run.overdrive.active).toBe(3);
    expect(g.run.money).toBe(money);
  });

  it("300 個でも 1 フレームの物理計算が軽い（目安 < 16ms）", () => {
    const w = new World();
    for (let i = 0; i < 300; i++) w.spawnAt(30 + (i % 20) * 19, 120 + Math.floor(i / 20) * 22, 0, 0);
    for (let i = 0; i < 10; i++) w.step(1 / 120);
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) w.step(1 / 120);
    const perStep = (performance.now() - t0) / 20;
    // 60fps のフレームでは 2 ステップ回すので、その 2 倍が 16ms を下回ること
    expect(perStep * 2).toBeLessThan(16);
  });
});

describe("CR-009 ボール大量時の倍率とスロー（REQ-016）", () => {
  it("ボール 120 個でも、倍率ピンに触れたボールには全部倍率が付く", () => {
    const g = quiet();
    g.newGame("mike");
    for (const o of g.run.objects.slice(0, 4)) o.kind = "mult";
    g.syncColliders();
    g.targetReached = true;
    g.run.ballsLeft = 999;
    g.run.autoFlipperOwned = true;
    g.autoOn = true;
    const touched = new Set<number>();
    const act = g.activate.bind(g);
    g.activate = (id, b, d) => {
      if (d === 0 && b && g.run.objects.find((o) => o.id === id)?.kind === "mult") touched.add(b.id);
      act(id, b, d);
    };
    for (let i = 0; i < 120; i++) g.world.spawnAt(40 + (i % 18) * 21, 100 + Math.floor(i / 18) * 24, 0, 0);
    for (let t = 0; t < 5; t += 1 / 120) g.update(1 / 120);
    const hit = g.world.balls.filter((b) => touched.has(b.id));
    expect(hit.length).toBeGreaterThan(20);
    expect(hit.every((b) => b.mult > 1)).toBe(true);
  });

  it("コインのお金はボールが大量でもオブジェクト単位で制限される", () => {
    const g = quiet();
    g.newGame("tora");
    const coin = g.run.objects.find((o) => o.kind === "coin");
    if (!coin) throw new Error("coin がない");
    const balls = Array.from({ length: 50 }, (_, i) => g.world.spawnAt(10 + i, 100, 0, 0));
    for (const b of balls) g.activate(coin.id, b, 0);
    expect(g.run.money).toBe(1);
  });

  it("終盤（Lv25）でもヒットストップでスローになっている時間は 1 割未満", () => {
    const g = quiet();
    g.newGame("mike");
    for (const o of g.run.objects) o.level = 25;
    g.syncColliders();
    g.targetReached = true;
    g.run.ballsLeft = 999;
    g.run.autoFlipperOwned = true;
    g.autoOn = true;
    for (let i = 0; i < 30; i++) g.world.spawnAt(40 + (i % 18) * 21, 100 + Math.floor(i / 18) * 24, 0, 0);
    let stopped = 0;
    let total = 0;
    for (let t = 0; t < 10; t += 1 / 120) {
      if (g.fx.hitStop > 0) stopped++;
      total++;
      g.update(1 / 120);
    }
    expect(stopped / total).toBeLessThan(0.1);
  });
});
