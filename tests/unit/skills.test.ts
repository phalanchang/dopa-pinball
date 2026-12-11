// CR-016 スキルスロット（REQ-022 / DAT-005 / FNC-016・017）
import { describe, expect, it } from "vitest";
import { Game } from "../../src/game/game";
import { makeRng } from "../../src/game/rng";
import { SUB_SKILLS, SUB_SKILL_MAX_LEVEL, showerBalls, subFeverMult } from "../../src/game/skills";
import {
  buySkillSlot,
  buySubSkill,
  newRun,
  openShop,
  placed,
  reroll,
  skillSlotPrice,
  subSkillPrice,
  subSkillUpgradeCost,
  upgradeSubSkill,
} from "../../src/game/state";

const quiet = () => new Game({ hud() {}, roundEnd() {}, mascot() {} });

describe("CR-016 スキルスロット（FNC-016）", () => {
  it("初期は 1 枠・空。ショップを開くと持っていない追加スキルが 1 個並ぶ", () => {
    const s = newRun(20);
    expect(s.skillSlots).toBe(1);
    expect(s.subSkills).toEqual([]);
    openShop(s, makeRng(1));
    expect(s.shop.skillOffer).not.toBeNull();
  });

  it("買うと Lv1 で入り所持金が減る。持っているものは並ばない", () => {
    const s = newRun(20);
    s.money = 100;
    openShop(s, makeRng(2));
    const kind = s.shop.skillOffer;
    if (!kind) throw new Error("no offer");
    const cost = subSkillPrice(s, kind);
    expect(buySubSkill(s).ok).toBe(true);
    expect(s.money).toBe(100 - cost);
    expect(s.subSkills).toEqual([{ kind, level: 1, spent: cost }]);
    expect(s.shop.skillOffer).toBeNull();
    const rng = makeRng(3);
    for (let i = 0; i < 30; i++) {
      s.money = 100;
      reroll(s, rng);
      expect(s.shop.skillOffer).not.toBe(kind);
    }
  });

  it("満杯なら入れ替え相手が必要。指定すると置き換わり、外したスキルは消える", () => {
    const s = newRun(20);
    s.money = 1000;
    s.shop.skillOffer = "shower";
    buySubSkill(s);
    s.shop.skillOffer = "thunder";
    expect(buySubSkill(s)).toEqual({ ok: false, reason: "スロットが満杯" });
    expect(buySubSkill(s, 0).ok).toBe(true);
    expect(s.subSkills.map((x) => x.kind)).toEqual(["thunder"]);
  });

  it("枠は $15 → $30 で最大 3。シロは 20% 引き", () => {
    const s = newRun(20);
    s.money = 100;
    expect(skillSlotPrice(s)).toBe(15);
    expect(buySkillSlot(s).ok).toBe(true);
    expect(skillSlotPrice(s)).toBe(30);
    expect(buySkillSlot(s).ok).toBe(true);
    expect(s.skillSlots).toBe(3);
    expect(skillSlotPrice(s)).toBeNull();
    expect(buySkillSlot(s).ok).toBe(false);
    expect(s.money).toBe(55);
    const shiro = newRun(20, "shiro");
    expect(skillSlotPrice(shiro)).toBe(12);
    expect(subSkillPrice(shiro, "koban")).toBe(10);
  });

  it("強化は Lv5 まで、費用はオブジェクト強化と同じ式（$10 なら 10/27/55/99）", () => {
    const s = newRun(20);
    s.money = 1000;
    s.shop.skillOffer = "shower";
    buySubSkill(s);
    const costs: number[] = [];
    while (s.subSkills[0].level < SUB_SKILL_MAX_LEVEL) {
      costs.push(subSkillUpgradeCost(s, s.subSkills[0]));
      expect(upgradeSubSkill(s, 0).ok).toBe(true);
    }
    expect(costs).toEqual([10, 27, 55, 99]);
    expect(upgradeSubSkill(s, 0)).toEqual({ ok: false, reason: "最大レベル" });
    expect(s.subSkills[0].spent).toBe(10 + 191);
  });

  it("6 種の数値（DAT-005）", () => {
    expect(Object.keys(SUB_SKILLS)).toHaveLength(6);
    expect([1, 5].map(subFeverMult)).toEqual([1.5, 2.5]);
    expect([1, 5].map(showerBalls)).toEqual([2, 6]);
  });
});

describe("CR-016 連動発動（FNC-017）", () => {
  const ready = (g: Game) => {
    g.skillCharge = 1;
    g.skillTime = 0;
  };

  it("メインスキルと同時にボールシャワーが出る（クロ: 8 + 2 個）", () => {
    const g = quiet();
    g.rng = makeRng(4);
    g.newGame("kuro");
    g.run.subSkills = [{ kind: "shower", level: 1, spent: 10 }];
    const before = g.world.balls.length;
    ready(g);
    expect(g.useSkill()).toBe(true);
    expect(g.world.balls.length).toBe(before + 8 + 2);
  });

  it("ミニフィーバーはメインが瞬間系でも 4 秒効き、ミケのフィーバーとは掛け算", () => {
    const g = quiet();
    g.newGame("mike");
    g.run.subSkills = [{ kind: "minifever", level: 1, spent: 10 }];
    ready(g);
    g.useSkill();
    expect(g.subFeverTime).toBe(4);
    expect(g.scoreBoost).toBe(3 * 1.5);
    const t = quiet();
    t.newGame("tora");
    t.run.subSkills = [{ kind: "minifever", level: 5, spent: 10 }];
    ready(t);
    t.useSkill();
    expect(t.skillTime).toBe(0);
    expect(t.scoreBoost).toBe(2.5);
  });

  it("ながもちは効果時間のあるスキルにだけ秒数を足す", () => {
    const g = quiet();
    g.newGame("shiro");
    g.run.subSkills = [
      { kind: "longer", level: 2, spent: 8 },
      { kind: "koban", level: 1, spent: 12 },
    ];
    g.run.skillSlots = 2;
    ready(g);
    g.useSkill();
    expect(g.skillTime).toBe(8 + 2);
    expect(g.kobanTime).toBe(4 + 2);
  });

  it("はやためでゲージが速くたまる", () => {
    const a = quiet();
    a.newGame("mike");
    const b = quiet();
    b.newGame("mike");
    b.run.subSkills = [{ kind: "quick", level: 5, spent: 8 }];
    a.update(1);
    b.update(1);
    expect(b.skillCharge).toBeCloseTo(a.skillCharge * 1.5, 5);
  });

  it("いかずちは配置済みオブジェクトを n 個発動して得点が入る", () => {
    const g = quiet();
    g.rng = makeRng(5);
    g.newGame("mike");
    g.run.subSkills = [{ kind: "thunder", level: 1, spent: 10 }];
    expect(placed(g.run).length).toBeGreaterThan(0);
    ready(g);
    g.useSkill();
    expect(g.run.score).toBeGreaterThan(0);
  });
});
