// みんなのランキング: 新しい版とクラシック版を 1 つの数値に詰める（累計スコアは 100 万単位に丸める）
import { describe, expect, it } from "vitest";
import { decodeRecord, encodeRecord, packRanks, unpackRanks } from "../../src/ranking";

describe("ランキングの数値", () => {
  it("記録は往復できる（累計は 100 万未満を切り捨て）", () => {
    expect(decodeRecord(encodeRecord(24, 285_279_255))).toEqual({ round: 24, totalScore: 285_000_000 });
  });
  it("ラウンドが上なら累計が低くても上位", () => {
    expect(encodeRecord(24, 1)).toBeGreaterThan(encodeRecord(23, 9_999_999_999));
  });
  it("同じラウンドなら累計が高い方が上位", () => {
    expect(encodeRecord(22, 86_826_177)).toBeGreaterThan(encodeRecord(22, 83_670_618));
  });
  it("2 つの版を詰めて取り出せる", () => {
    const v = packRanks(encodeRecord(24, 285_279_255), encodeRecord(22, 86_826_177));
    const u = unpackRanks(v);
    expect(decodeRecord(u.newKey).round).toBe(24);
    expect(decodeRecord(u.classicKey)).toEqual({ round: 22, totalScore: 86_000_000 });
  });
  it("どちらかが良くなれば値は大きくなる（Palcade の最高値に最新が入る）", () => {
    const base = packRanks(encodeRecord(10, 5e6), encodeRecord(8, 3e6));
    expect(packRanks(encodeRecord(11, 0), encodeRecord(8, 3e6))).toBeGreaterThan(base);
    expect(packRanks(encodeRecord(10, 5e6), encodeRecord(9, 0))).toBeGreaterThan(base);
  });
  it("安全な整数に収まる", () => {
    expect(packRanks(encodeRecord(99, 1e12), encodeRecord(99, 1e12))).toBeLessThan(Number.MAX_SAFE_INTEGER);
  });
  it("「改」の旧形式の値は、クラシック版の記録として読む", () => {
    const u = unpackRanks(22_000_083_670_618);
    expect(u.newKey).toBe(0);
    expect(decodeRecord(u.classicKey)).toEqual({ round: 22, totalScore: 83_000_000 });
  });
  it("新しい形式の値は、旧形式のどの値よりも大きい", () => {
    expect(packRanks(0, 1)).toBeGreaterThan(99 * 1e12 + 999_999_999_999);
  });
});
