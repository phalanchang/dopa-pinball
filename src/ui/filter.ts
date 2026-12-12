// CR-031 / SCR-002 #15: ショップの絞り込み（宝石タブのオブジェクト一覧・宝石袋、強化タブの盤面エディタ）
import { CATALOG, MAX_LEVEL, type ObjectInstance, type ObjectKind } from "../game/catalog";
import { GEM_KINDS, type GemInstance, type GemKind } from "../game/gems";
import { type RunState, objectUpgradeCost } from "../game/state";

const OBJ_KINDS = Object.keys(CATALOG) as ObjectKind[];

/** ショップの絞り込みの状態（ランの間だけ覚える。保存しない） */
export interface ShopFilter {
  /** オブジェクトの種類（強化タブ・宝石タブで共通）。null = 全部 */
  kind: ObjectKind | null;
  /** 宝石タブ: 空きソケットがある物だけ */
  free: boolean;
  /** 強化タブ: 今のお金で強化できる物だけ */
  canUp: boolean;
  /** 宝石袋: 宝石の種類。null = 全部 */
  gem: GemKind | null;
}

export const emptyFilter = (): ShopFilter => ({ kind: null, free: false, canUp: false, gem: null });

/** 持っている種類と数（カタログ順） */
export function objectKindCounts(objs: readonly ObjectInstance[]): { kind: ObjectKind; n: number }[] {
  return OBJ_KINDS.map((kind) => ({ kind, n: objs.filter((o) => o.kind === kind).length })).filter(
    (c) => c.n > 0,
  );
}

/** 持っている宝石の種類と数（カタログ順） */
export function gemKindCounts(gems: readonly GemInstance[]): { kind: GemKind; n: number }[] {
  return GEM_KINDS.map((kind) => ({ kind, n: gems.filter((g) => g.gem === kind).length })).filter(
    (c) => c.n > 0,
  );
}

/** 選んだ種類が一覧に無ければ「全部」として扱う */
export function effectiveKind<K extends string>(kind: K | null, counts: readonly { kind: K }[]): K | null {
  return kind && counts.some((c) => c.kind === kind) ? kind : null;
}

export const hasFreeSocket = (o: ObjectInstance) => (o.sockets ?? []).includes(null);

export function canUpgradeNow(run: RunState, o: ObjectInstance): boolean {
  return o.level < MAX_LEVEL && objectUpgradeCost(run, o) <= run.money;
}

/** 宝石タブのオブジェクト一覧: ソケット付きの物を、種類・空きありで絞る */
export function filterHolders(objs: readonly ObjectInstance[], f: ShopFilter): ObjectInstance[] {
  const holders = objs.filter((o) => o.sockets?.length);
  const kind = effectiveKind(f.kind, objectKindCounts(holders));
  return holders.filter((o) => (!kind || o.kind === kind) && (!f.free || hasFreeSocket(o)));
}

/** 強化タブ: 盤面エディタで普通に描く物か（false なら薄く描く） */
export function matchUpgrade(run: RunState, o: ObjectInstance, f: ShopFilter): boolean {
  const kind = effectiveKind(f.kind, objectKindCounts(run.objects));
  return (!kind || o.kind === kind) && (!f.canUp || canUpgradeNow(run, o));
}

/** 宝石袋: 種類で絞り、ランクの高い順（同じランクは手に入れた順） */
export function filterBag(gems: readonly GemInstance[], f: ShopFilter): GemInstance[] {
  const kind = effectiveKind(f.gem, gemKindCounts(gems));
  return gems
    .map((g, i) => ({ g, i }))
    .filter(({ g }) => !kind || g.gem === kind)
    .sort((a, b) => b.g.rank - a.g.rank || a.i - b.i)
    .map(({ g }) => g);
}
