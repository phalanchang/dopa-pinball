// CR-015 / REQ-021 宝石ソケット（DAT-004・FNC-014・FNC-015）
import { describe, expect, it } from "vitest";
import { CATALOG } from "../../src/game/catalog";
import { computeHit } from "../../src/game/effects";
import { Game } from "../../src/game/game";
import {
  type GemInstance,
  applyGems,
  gemBasePrice,
  gemCooldownMul,
  rankOf,
  rollGemRank,
  rollSockets,
} from "../../src/game/gems";
import { makeRng } from "../../src/game/rng";
import {
  buyGem,
  buyItem,
  itemPrice,
  newRun,
  openShop,
  sellGem,
  sellObject,
  shopGemPrice,
  socketGem,
  unsocketGem,
} from "../../src/game/state";

const gem = (g: GemInstance["gem"], rank: GemInstance["rank"] = 1, id = 1): GemInstance => ({
  id,
  gem: g,
  rank,
  spent: 0,
});
const never = () => 0.999;
const always = () => 0;

describe("CR-015 ソケットとレアリティ", () => {
  it("ソケット数の分布が DAT-004 の確率に近い", () => {
    const rng = makeRng(1);
    const n = [0, 0, 0, 0];
    for (let i = 0; i < 20000; i++) n[rollSockets(rng)]++;
    expect(n[0] / 20000).toBeCloseTo(0.6, 1);
    expect(n[1] / 20000).toBeCloseTo(0.27, 1);
    expect(n[3]).toBeGreaterThan(0);
  });
  it("ランクの分布と、至宝が一番出にくいこと", () => {
    const rng = makeRng(2);
    const n = [0, 0, 0, 0, 0];
    for (let i = 0; i < 20000; i++) n[rollGemRank(rng)]++;
    expect(n[1] / 20000).toBeCloseTo(0.55, 1);
    expect(n[4]).toBeLessThan(n[3]);
  });
  it("総合ランク = 種類の★＋ソケット数", () => {
    expect(rankOf("peg", 0)).toBe("normal");
    expect(rankOf("bumper", 2)).toBe("rare");
    expect(rankOf("coin", 2)).toBe("epic");
    expect(rankOf("split", 3)).toBe("legend");
    expect(rankOf("gemtoy", 0)).toBe("epic");
  });
  it("ソケットが多い商品は高く、買うとソケットを保って置かれる", () => {
    const run = newRun(20);
    run.money = 1000;
    run.shop.items = [{ kind: "bumper", sold: false, sockets: 2 }];
    const cost = itemPrice(run, run.shop.items[0]);
    expect(cost).toBe(Math.ceil(CATALOG.bumper.price * 1.6));
    expect(buyItem(run, 0).ok).toBe(true);
    const o = run.objects[run.objects.length - 1];
    expect(o.sockets).toEqual([null, null]);
    expect(o.spent).toBe(cost);
  });
  it("初期配置はソケット 0、ショップを開くと宝石枠が並ぶ", () => {
    const run = newRun(20);
    expect(run.objects.every((o) => !o.sockets?.length)).toBe(true);
    openShop(run, makeRng(3));
    expect(run.shop.gem).toBeTruthy();
    expect(run.shop.items.every((i) => (i.sockets ?? 0) >= 0)).toBe(true);
  });
});

describe("CR-015 宝石の追加効果", () => {
  it("ルビー: 基礎点 +30%×ランク倍率、至宝は +150%", () => {
    const out = computeHit("bumper", 10, never);
    applyGems(out, [gem("ruby", 1)], true, never);
    expect(out.base).toBe(130);
    const out4 = computeHit("bumper", 10, never);
    applyGems(out4, [gem("ruby", 4)], true, never);
    expect(out4.base).toBe(250);
  });
  it("トパーズはボールがあるときだけ倍率を足す", () => {
    const a = computeHit("peg", 1, never);
    applyGems(a, [gem("topaz", 2)], true, never);
    expect(a.multAdd).toBeCloseTo(0.1);
    const b = computeHit("peg", 1, never);
    applyGems(b, [gem("topaz", 2)], false, never);
    expect(b.multAdd).toBe(0);
  });
  it("サファイア・エメラルドは確率で発動する", () => {
    const a = computeHit("peg", 1, never);
    const ea = applyGems(a, [gem("sapphire"), gem("emerald")], true, always);
    expect(a.money).toBe(1);
    expect(ea.again).toBe(true);
    const b = computeHit("peg", 1, never);
    const eb = applyGems(b, [gem("sapphire"), gem("emerald")], true, never);
    expect(b.money).toBe(0);
    expect(eb.again).toBe(false);
  });
  it("アメジストで待ち時間が減り、下限は 30%", () => {
    expect(gemCooldownMul([gem("amethyst", 1)])).toBeCloseTo(0.85);
    expect(gemCooldownMul([gem("amethyst", 4), gem("amethyst", 4)])).toBeCloseTo(0.3);
    expect(gemCooldownMul(undefined)).toBe(1);
  });
  it("ダイヤは他の宝石を強め、ダイヤ同士は一番高いランクだけ効く", () => {
    const out = computeHit("bumper", 10, never);
    applyGems(out, [gem("ruby", 1), gem("diamond", 1)], true, never);
    expect(out.base).toBe(Math.round(100 * (1 + 0.3 * 1.5)));
    const out2 = computeHit("bumper", 10, never);
    applyGems(out2, [gem("ruby", 1), gem("diamond", 1), gem("diamond", 2)], true, never);
    expect(out2.base).toBe(Math.round(100 * (1 + 0.3 * 2)));
  });
  it("空きソケットだけなら何も変わらない", () => {
    const out = computeHit("bumper", 3, never);
    applyGems(out, [null, null], true, never);
    expect(out.base).toBe(30);
  });
});

describe("CR-015 宝石の売買・付け外し", () => {
  it("宝石を買って嵌め、外し、売る（70%）", () => {
    const run = newRun(20);
    run.money = 1000;
    run.shop.gem = { gem: "ruby", rank: 2, sold: false };
    const cost = shopGemPrice(run);
    expect(cost).toBe(gemBasePrice("ruby", 2));
    expect(buyGem(run).ok).toBe(true);
    expect(buyGem(run).ok).toBe(false);
    const g = run.gems[0];
    const o = run.objects[0];
    expect(socketGem(run, g.id, o.id).ok).toBe(false); // ソケットなし
    o.sockets = [null];
    expect(socketGem(run, g.id, o.id).ok).toBe(true);
    expect(run.gems.length).toBe(0);
    expect(unsocketGem(run, o.id, 0).ok).toBe(true);
    expect(run.gems.length).toBe(1);
    const before = run.money;
    expect(sellGem(run, g.id).ok).toBe(true);
    expect(run.money - before).toBe(Math.floor(cost * 0.7));
  });
  it("オブジェクトを売ると嵌まっていた宝石は宝石袋へ戻る", () => {
    const run = newRun(20);
    const o = run.objects[0];
    o.sockets = [gem("ruby", 3, 999), null];
    const value = Math.floor(o.spent * 0.7);
    const before = run.money;
    expect(sellObject(run, o.id).ok).toBe(true);
    expect(run.money - before).toBe(value);
    expect(run.gems.map((g) => g.id)).toEqual([999]);
  });
  it("シロは宝石も 20% 引き", () => {
    const run = newRun(20, "shiro");
    run.shop.gem = { gem: "diamond", rank: 1, sold: false };
    expect(shopGemPrice(run)).toBe(12);
  });
});

describe("CR-015 宝石トイとエメラルド（Game）", () => {
  const quiet = () => new Game({ hud() {}, roundEnd() {}, mascot() {} });
  it("宝石トイは当たると宝石を落とし、1 ラウンド 3 個まで", () => {
    const g = quiet();
    g.newGame("mike");
    g.rng = () => 0; // 必ず落ちる
    const toy = g.run.objects[0];
    toy.kind = "gemtoy";
    g.syncColliders();
    for (let i = 0; i < 10; i++) {
      g.time += 5; // クールダウンを越える
      g.activate(toy.id, null, 0);
    }
    expect(g.run.gems.length).toBe(3);
    expect(g.run.gems[0].spent).toBeGreaterThan(0);
    g.startRound();
    expect(g.run.gemDropsThisRound).toBe(0);
  });
  it("エメラルドが当たると同じオブジェクトがもう一度発動する", () => {
    const g = quiet();
    g.newGame("mike");
    g.rng = () => 0;
    const o = g.run.objects.find((x) => x.kind === "bumper");
    if (!o) throw new Error("bumper なし");
    o.sockets = [gem("emerald", 1)];
    const before = g.run.score;
    g.activate(o.id, null, 0);
    const once = 10; // bumper Lv1 の基礎点
    expect(g.run.score - before).toBeGreaterThan(once);
  });
});
