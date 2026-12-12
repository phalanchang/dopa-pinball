// CR-018 詳細統計とリーダーボード（REQ-024 / FNC-020 / FNC-021）
import { describe, expect, it } from "vitest";
import { Game, type RoundResult } from "../../src/game/game";
import {
  MAX_RUNS,
  RANK_SIZE,
  type RunRecord,
  addObjectStat,
  addRun,
  addTotals,
  emptyStats,
  emptyTotals,
  formatSec,
  objectRanking,
  ranking,
} from "../../src/game/stats";
import { World } from "../../src/physics/world";

const rec = (over: Partial<RunRecord>, t: number): RunRecord => ({
  version: "v2",
  character: "mike",
  round: 1,
  totalScore: 0,
  ...emptyStats(),
  endedAt: t,
  ...over,
});

describe("CR-018 順位（FNC-021）", () => {
  it("統計ごとに降順・上位 10 件。値 0 は載せない", () => {
    const runs = Array.from({ length: 15 }, (_, i) => rec({ moneyEarned: i * 10 }, i));
    const top = ranking(runs, "moneyEarned");
    expect(top).toHaveLength(RANK_SIZE);
    expect(top[0].moneyEarned).toBe(140);
    expect(ranking([rec({}, 1)], "cloneScore")).toHaveLength(0);
  });

  it("到達ラウンドは同じなら総ポイント、同値は早い記録が上", () => {
    const a = rec({ round: 5, totalScore: 100 }, 1);
    const b = rec({ round: 5, totalScore: 200 }, 2);
    const c = rec({ round: 5, totalScore: 200 }, 3);
    expect(ranking([c, a, b], "round")).toEqual([b, c, a]);
  });

  it("addRun は新しい記録の順位を返す", () => {
    const old = [rec({ totalScore: 500, moneyEarned: 50 }, 1)];
    const r = rec({ totalScore: 1000, moneyEarned: 10 }, 2);
    const { ranks } = addRun(old, r);
    expect(ranks.totalScore).toBe(1);
    expect(ranks.moneyEarned).toBe(2);
    expect(ranks.cloneScore).toBeUndefined();
  });

  it("上限を超えたら上位に入っていない古い記録から捨てる", () => {
    const runs = Array.from({ length: MAX_RUNS }, (_, i) => rec({ round: 1, totalScore: 1 }, i + 10));
    const champ = rec({ round: 99, totalScore: 1 }, 0); // いちばん古いが 1 位
    const { runs: kept } = addRun([champ, ...runs], rec({ round: 1, totalScore: 1 }, 9999));
    expect(kept).toHaveLength(MAX_RUNS);
    expect(kept).toContain(champ);
  });

  it("通算の加算と時間の表示", () => {
    const t = addTotals(emptyTotals(), rec({ totalScore: 10, moneyEarned: 5, playSec: 30 }, 1));
    expect(t).toMatchObject({ plays: 1, totalScore: 10, moneyEarned: 5, playSec: 30 });
    expect(formatSec(75)).toBe("1:15");
    expect(formatSec(3725)).toBe("1:02:05");
  });
});

describe("CR-018 集計（FNC-020）", () => {
  it("分裂・スキルで出たボールだけが分身", () => {
    const w = new World();
    expect(w.spawnOnPlunger().clone).toBe(false);
    expect(w.spawnAt(100, 100, 0, 0).clone).toBe(true);
  });

  it("分身の得点・稼いだお金・ラウンド最高・ゲームオーバーで記録", () => {
    let result: RoundResult | null = null;
    const g = new Game({
      hud() {},
      mascot() {},
      roundEnd: (r) => {
        result = r;
      },
    });
    g.newGame("mike");
    const coin = g.run.objects.find((o) => o.kind === "coin");
    if (!coin) throw new Error("no coin");
    const clone = g.world.spawnAt(100, 100, 0, 0);
    g.activate(coin.id, clone, 0);
    const st = g.run.stats;
    expect(st.cloneScore).toBeGreaterThan(0);
    expect(st.cloneScore).toBe(g.run.totalScore);
    expect(st.moneyEarned).toBe(g.run.money);
    const plunger = g.world.balls.find((b) => !b.clone) ?? null;
    const bumper = g.run.objects.find((o) => o.kind === "bumper");
    if (!bumper) throw new Error("no bumper");
    g.activate(bumper.id, plunger, 0);
    expect(g.run.totalScore).toBeGreaterThan(st.cloneScore);
    g.update(0.5);
    expect(st.playSec).toBeGreaterThan(0);
    g.debugForceEnd(false);
    const r = result as RoundResult | null;
    expect(r?.record?.round).toBe(1);
    expect(r?.record?.bestRoundScore).toBe(g.run.score);
    expect(r?.record?.cloneScore).toBe(st.cloneScore);
  });
});

describe("CR-026 オブジェクト別成績（FNC-020 / DAT-007）", () => {
  it("種類ごとに合算し、ポイント → 回数 → お金の順に並ぶ", () => {
    const s = {};
    addObjectStat(s, "peg", 10, 0);
    addObjectStat(s, "peg", 10, 0);
    addObjectStat(s, "bumper", 50, 0);
    addObjectStat(s, "coin", 0, 3);
    addObjectStat(s, "mult", 0, 0);
    addObjectStat(s, "mult", 0, 0);
    const r = objectRanking(s);
    expect(r.map((x) => x.kind)).toEqual(["bumper", "peg", "mult", "coin"]);
    expect(r[1]).toMatchObject({ points: 20, hits: 2, money: 0 });
  });

  it("activate の発動が種類別に入り、合計が獲得ポイントと合う。倉庫・待ち時間中は数えない", () => {
    const g = new Game({ hud() {}, mascot() {}, roundEnd() {} });
    g.newGame("mike");
    expect(g.run.objStats).toEqual({});
    const coin = g.run.objects.find((o) => o.kind === "coin");
    const bumper = g.run.objects.find((o) => o.kind === "bumper");
    if (!coin || !bumper) throw new Error("no start objects");
    g.activate(coin.id, null, 0);
    g.activate(bumper.id, null, 0);
    g.activate(bumper.id, null, 0); // 待ち時間中なので発動しない
    const st = g.run.objStats;
    expect(st.bumper?.hits).toBe(1);
    expect(st.coin?.hits).toBe(1);
    expect(st.coin?.money).toBeGreaterThan(0);
    const sum = objectRanking(st).reduce((a, x) => a + x.points, 0);
    expect(sum).toBe(g.run.totalScore);
    g.newGame("mike");
    expect(g.run.objStats).toEqual({});
  });
});
