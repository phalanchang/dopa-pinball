// CR-031: ショップの絞り込み
import { describe, expect, it } from "vitest";
import type { ObjectInstance } from "../../src/game/catalog";
import type { GemInstance } from "../../src/game/gems";
import { newRun } from "../../src/game/state";
import {
  emptyFilter,
  filterBag,
  filterHolders,
  gemKindCounts,
  matchUpgrade,
  objectKindCounts,
} from "../../src/ui/filter";

const obj = (id: number, kind: ObjectInstance["kind"], sockets?: ObjectInstance["sockets"]): ObjectInstance =>
  ({ id, kind, level: 1, slot: id, spent: 5, sockets }) as ObjectInstance;
const gem = (id: number, g: GemInstance["gem"], rank: GemInstance["rank"]): GemInstance => ({
  id,
  gem: g,
  rank,
  spent: 6,
});

describe("CR-031 絞り込み", () => {
  const ruby = gem(100, "ruby", 1);
  const objs = [
    obj(1, "peg", [null]),
    obj(2, "bumper", [ruby, null]),
    obj(3, "bumper", [ruby]),
    obj(4, "coin"),
    obj(5, "peg"),
  ];

  it("持っている種類と数をカタログ順に出す", () => {
    expect(objectKindCounts(objs)).toEqual([
      { kind: "peg", n: 2 },
      { kind: "bumper", n: 2 },
      { kind: "coin", n: 1 },
    ]);
  });

  it("宝石タブの一覧: ソケット付きだけ・種類と空きありで絞れる", () => {
    const f = emptyFilter();
    expect(filterHolders(objs, f).map((o) => o.id)).toEqual([1, 2, 3]);
    f.kind = "bumper";
    expect(filterHolders(objs, f).map((o) => o.id)).toEqual([2, 3]);
    f.free = true;
    expect(filterHolders(objs, f).map((o) => o.id)).toEqual([2]);
  });

  it("ソケット付きに無い種類を選んでいたら全部として扱う", () => {
    const f = { ...emptyFilter(), kind: "coin" as const };
    expect(filterHolders(objs, f).map((o) => o.id)).toEqual([1, 2, 3]);
  });

  it("強化タブ: 種類と強化できるで判定する", () => {
    const run = newRun(20);
    run.objects = objs;
    run.money = 0;
    const f = { ...emptyFilter(), kind: "peg" as const };
    expect(matchUpgrade(run, objs[0], f)).toBe(true);
    expect(matchUpgrade(run, objs[1], f)).toBe(false);
    f.canUp = true;
    expect(matchUpgrade(run, objs[0], f)).toBe(false);
    run.money = 1_000_000;
    expect(matchUpgrade(run, objs[0], f)).toBe(true);
  });

  it("宝石袋: 種類で絞り、ランクの高い順（同ランクは入手順）", () => {
    const bag = [gem(1, "ruby", 1), gem(2, "topaz", 3), gem(3, "ruby", 3), gem(4, "ruby", 2)];
    expect(gemKindCounts(bag)).toEqual([
      { kind: "ruby", n: 3 },
      { kind: "topaz", n: 1 },
    ]);
    const f = emptyFilter();
    expect(filterBag(bag, f).map((g) => g.id)).toEqual([2, 3, 4, 1]);
    f.gem = "ruby";
    expect(filterBag(bag, f).map((g) => g.id)).toEqual([3, 4, 1]);
  });
});
