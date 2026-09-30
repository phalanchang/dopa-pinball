import { describe, expect, it } from "vitest";
import { MAX_LEVEL } from "../../src/game/catalog";
import { computeHit } from "../../src/game/effects";
import { makeRng } from "../../src/game/rng";
import {
  clearReward,
  comboMultiplier,
  interest,
  points,
  targetScore,
  upgradeCost,
} from "../../src/game/rules";
import {
  STORAGE,
  buyExtraBall,
  buyItem,
  itemPrice,
  newRun,
  openShop,
  reroll,
  startNextRound,
  stored,
  upgradeObject,
} from "../../src/game/state";

describe("rules（FNC-003）", () => {
  it("目標スコアはラウンドとともに上がる", () => {
    expect(targetScore(1)).toBe(300);
    for (let r = 1; r < 20; r++) expect(targetScore(r + 1)).toBeGreaterThan(targetScore(r));
  });

  it("利子は 5 ごとに +1、上限 5", () => {
    expect(interest(4)).toBe(0);
    expect(interest(12)).toBe(2);
    expect(interest(999)).toBe(5);
    expect(clearReward(10)).toBe(7);
  });

  it("コンボで得点倍率が上がる", () => {
    expect(comboMultiplier(0)).toBe(1);
    expect(points(10, 1, 10)).toBe(15);
    expect(points(10, 1.5, 0)).toBe(15);
  });
});

describe("オブジェクト効果（REQ-002）", () => {
  const rng = makeRng(1);
  it("レベルが高いほど効果が大きい", () => {
    expect(computeHit("bumper", 3, rng).base).toBeGreaterThan(computeHit("bumper", 1, rng).base);
    expect(computeHit("coin", 4, rng).money).toBe(4);
    expect(computeHit("mult", 2, rng).multAdd).toBeCloseTo(0.2);
  });

  it("特殊効果の種別", () => {
    expect(computeHit("bomb", 1, rng).special).toBe("bomb");
    expect(computeHit("zap", 1, rng).special).toBe("zap");
    expect(computeHit("split", 1, rng).special).toBe("split");
  });

  it("ラッキー7 は確率で JACKPOT", () => {
    const always = computeHit("lucky", 5, () => 0.01);
    expect(always.jackpot).toBe(true);
    expect(always.money).toBe(3);
    expect(computeHit("lucky", 1, () => 0.5).jackpot).toBe(false);
  });
});

describe("ショップ（REQ-004）", () => {
  it("初期盤面と商品 3 枠", () => {
    const s = newRun(20);
    expect(s.objects.length).toBe(7);
    openShop(s, makeRng(3));
    expect(s.shop.items).toHaveLength(3);
  });

  it("お金が足りれば購入でき、空きスロットに配置される", () => {
    const s = newRun(20);
    openShop(s, makeRng(3));
    s.money = 100;
    const before = s.objects.length;
    const price = itemPrice(s, s.shop.items[0]);
    expect(buyItem(s, 0).ok).toBe(true);
    expect(s.money).toBe(100 - price);
    expect(s.objects.length).toBe(before + 1);
    expect(new Set(s.objects.map((o) => o.slot)).size).toBe(s.objects.length);
    expect(buyItem(s, 0)).toEqual({ ok: false, reason: "売り切れ" });
  });

  it("お金が足りなければ購入・強化できない", () => {
    const s = newRun(20);
    openShop(s, makeRng(3));
    s.money = 0;
    expect(buyItem(s, 0).ok).toBe(false);
    expect(upgradeObject(s, s.objects[0].id).ok).toBe(false);
    expect(reroll(s, makeRng(1)).ok).toBe(false);
  });

  it("REQ-009: 盤面が満杯でも購入でき、倉庫に入る", () => {
    const s = newRun(7);
    openShop(s, makeRng(3));
    s.money = 100;
    expect(buyItem(s, 0).ok).toBe(true);
    expect(stored(s)).toHaveLength(1);
    expect(stored(s)[0].slot).toBe(STORAGE);
  });

  it("REQ-010: 強化でレベルが上がり、最大 Lv30。費用は急激に高くなる", () => {
    const s = newRun(20);
    s.money = 1e12;
    const o = s.objects[0];
    let spent = 0;
    for (let l = 1; l < MAX_LEVEL; l++) spent += upgradeCost(o.kind, l);
    for (let i = 1; i < MAX_LEVEL; i++) expect(upgradeObject(s, o.id).ok).toBe(true);
    expect(o.level).toBe(30);
    expect(s.money).toBe(1e12 - spent);
    expect(upgradeObject(s, o.id)).toEqual({ ok: false, reason: "最大レベル" });
    // バンパー（$4）: Lv1→2 は $4、Lv10→11 は $596
    expect(upgradeCost("bumper", 1)).toBe(4);
    expect(upgradeCost("bumper", 10)).toBe(596);
    for (let l = 2; l < 30; l++) {
      const inc = upgradeCost("bumper", l + 1) - upgradeCost("bumper", l);
      expect(inc).toBeGreaterThan(upgradeCost("bumper", l) - upgradeCost("bumper", l - 1));
    }
  });

  it("リロールは回数ごとに高くなる / ボール+1 で持ちボールが増える", () => {
    const s = newRun(20);
    openShop(s, makeRng(3));
    s.money = 100;
    reroll(s, makeRng(4));
    reroll(s, makeRng(5));
    expect(s.money).toBe(100 - 2 - 3);
    expect(buyExtraBall(s).ok).toBe(true);
    startNextRound(s);
    expect(s.ballsLeft).toBe(4);
    expect(s.round).toBe(2);
    expect(s.score).toBe(0);
  });
});
