// DAT-004 宝石カタログ・ランク・ソケット/レアリティの表（ここが正） / FNC-014 ソケット抽選 / FNC-015 宝石の追加効果
import type { ObjectKind } from "./catalog";
import type { HitOutcome } from "./effects";
import type { Rng } from "./rng";

export type GemKind = "ruby" | "sapphire" | "topaz" | "amethyst" | "emerald" | "diamond";
export type GemRank = 1 | 2 | 3 | 4;

export interface GemDef {
  kind: GemKind;
  name: string;
  color: string;
  price: number;
  weight: number;
  /** ランクの効果倍率 r を受けて説明文を返す */
  describe: (r: number) => string;
}

export interface GemInstance {
  id: number;
  gem: GemKind;
  rank: GemRank;
  /** 払った額（トイから落ちた物は定価）。売却額 = floor(spent × SELL_RATE) */
  spent: number;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

export const GEMS: Record<GemKind, GemDef> = {
  ruby: {
    kind: "ruby",
    name: "ルビー",
    color: "#ef4444",
    price: 6,
    weight: 10,
    describe: (r) => `点 +${pct(0.3 * r)}`,
  },
  sapphire: {
    kind: "sapphire",
    name: "サファイア",
    color: "#3b82f6",
    price: 8,
    weight: 6,
    describe: (r) => `${pct(Math.min(1, 0.1 * r))} で +$1`,
  },
  topaz: {
    kind: "topaz",
    name: "トパーズ",
    color: "#eab308",
    price: 7,
    weight: 8,
    describe: (r) => `倍率 +${(0.05 * r).toFixed(2)}`,
  },
  amethyst: {
    kind: "amethyst",
    name: "アメジスト",
    color: "#a855f7",
    price: 7,
    weight: 8,
    describe: (r) => `待ち時間 −${pct(0.15 * r)}`,
  },
  emerald: {
    kind: "emerald",
    name: "エメラルド",
    color: "#22c55e",
    price: 9,
    weight: 5,
    describe: (r) => `${pct(Math.min(1, 0.06 * r))} でもう一度発動`,
  },
  diamond: {
    kind: "diamond",
    name: "ダイヤ",
    color: "#e0f2fe",
    price: 15,
    weight: 2,
    describe: (r) => `他の宝石 ×${(1 + 0.5 * r).toFixed(1)}`,
  },
};

export const GEM_KINDS = Object.keys(GEMS) as GemKind[];

export interface RankDef {
  name: string;
  chance: number;
  /** 効果の倍率 r */
  effect: number;
  /** 価格の倍率 */
  priceMul: number;
}

export const RANKS: Record<GemRank, RankDef> = {
  1: { name: "欠片", chance: 0.55, effect: 1, priceMul: 1 },
  2: { name: "原石", chance: 0.3, effect: 2, priceMul: 2 },
  3: { name: "輝石", chance: 0.12, effect: 3, priceMul: 3.5 },
  4: { name: "至宝", chance: 0.03, effect: 5, priceMul: 6 },
};

export function gemName(g: { gem: GemKind; rank: GemRank }): string {
  return `${GEMS[g.gem].name}（${RANKS[g.rank].name}）`;
}

export function describeGem(g: { gem: GemKind; rank: GemRank }): string {
  return GEMS[g.gem].describe(RANKS[g.rank].effect);
}

/** 宝石の定価（割引前） */
export function gemBasePrice(gem: GemKind, rank: GemRank): number {
  return Math.ceil(GEMS[gem].price * RANKS[rank].priceMul);
}

export function rollGemKind(rng: Rng): GemKind {
  const total = GEM_KINDS.reduce((a, k) => a + GEMS[k].weight, 0);
  let r = rng() * total;
  for (const k of GEM_KINDS) {
    r -= GEMS[k].weight;
    if (r < 0) return k;
  }
  return GEM_KINDS[0];
}

export function rollGemRank(rng: Rng): GemRank {
  let r = rng();
  for (const k of [1, 2, 3, 4] as GemRank[]) {
    r -= RANKS[k].chance;
    if (r < 0) return k;
  }
  return 1;
}

// ---- FNC-014 ソケットとレアリティ ----

/** ソケット数ごとの確率（0〜3 個） */
export const SOCKET_CHANCE = [0.6, 0.27, 0.1, 0.03];
export const SOCKET_PRICE_MUL = [1, 1.3, 1.6, 2];

export function rollSockets(rng: Rng): number {
  let r = rng();
  for (let i = 0; i < SOCKET_CHANCE.length; i++) {
    r -= SOCKET_CHANCE[i];
    if (r < 0) return i;
  }
  return 0;
}

export function socketPriceMul(n: number): number {
  return SOCKET_PRICE_MUL[Math.max(0, Math.min(3, n))];
}

const KIND_STARS: Record<ObjectKind, number> = {
  peg: 1,
  bumper: 1,
  coin: 2,
  mult: 2,
  lucky: 2,
  bomb: 3,
  zap: 3,
  split: 3,
  gemtoy: 4,
};

export function kindRarity(kind: ObjectKind): number {
  return KIND_STARS[kind];
}

export type ObjRank = "normal" | "rare" | "epic" | "legend";

export const OBJ_RANKS: Record<ObjRank, { name: string; color: string }> = {
  normal: { name: "ノーマル", color: "#94a3b8" },
  rare: { name: "レア", color: "#38bdf8" },
  epic: { name: "エピック", color: "#c084fc" },
  legend: { name: "レジェンド", color: "#fbbf24" },
};

/** 総合点 = 種類の★ ＋ ソケット数 → ランク */
export function rankOf(kind: ObjectKind, sockets: number): ObjRank {
  const p = kindRarity(kind) + sockets;
  if (p >= 5) return "legend";
  if (p === 4) return "epic";
  if (p === 3) return "rare";
  return "normal";
}

// ---- FNC-015 追加効果 ----

export interface GemEffect {
  /** クールダウンに掛ける倍率（1 = 変化なし） */
  cdMul: number;
  /** もう一度発動するか（エメラルド） */
  again: boolean;
  /** 効果が出た宝石の色（演出用） */
  sparkle: string[];
}

/** ソケット中の宝石を数える（効果倍率 r の合計）。ダイヤは別扱い */
function sums(sockets: readonly (GemInstance | null)[]): { r: Record<GemKind, number[]>; diamond: number } {
  const r: Record<GemKind, number[]> = {
    ruby: [],
    sapphire: [],
    topaz: [],
    amethyst: [],
    emerald: [],
    diamond: [],
  };
  let diamond = 0;
  for (const g of sockets) {
    if (!g) continue;
    const e = RANKS[g.rank].effect;
    if (g.gem === "diamond") diamond = Math.max(diamond, e);
    else r[g.gem].push(e);
  }
  return { r, diamond };
}

/** ダイヤの倍率（なければ 1） */
export function diamondBoost(sockets: readonly (GemInstance | null)[]): number {
  const d = sums(sockets).diamond;
  return d > 0 ? 1 + 0.5 * d : 1;
}

/** クールダウンの倍率（アメジスト）。下限 0.3 */
export function gemCooldownMul(sockets: readonly (GemInstance | null)[] | undefined): number {
  if (!sockets?.length) return 1;
  const { r } = sums(sockets);
  const boost = diamondBoost(sockets);
  const cut = r.amethyst.reduce((a, e) => a + 0.15 * e, 0) * boost;
  return Math.max(0.3, 1 - cut);
}

/**
 * 当たったときの結果に宝石の効果を重ねる（純関数。out を書き換える）。
 * hasBall = false（連鎖での発動）のときトパーズは効かない
 */
export function applyGems(
  out: HitOutcome,
  sockets: readonly (GemInstance | null)[] | undefined,
  hasBall: boolean,
  rng: Rng,
): GemEffect {
  const eff: GemEffect = { cdMul: 1, again: false, sparkle: [] };
  if (!sockets?.length) return eff;
  const { r } = sums(sockets);
  const boost = diamondBoost(sockets);
  const fired = new Set<GemKind>();
  if (r.ruby.length) {
    out.base = Math.round(out.base * (1 + r.ruby.reduce((a, e) => a + 0.3 * e, 0) * boost));
    fired.add("ruby");
  }
  for (const e of r.sapphire) {
    if (rng() < Math.min(1, 0.1 * e * boost)) {
      out.money += 1;
      fired.add("sapphire");
    }
  }
  if (r.topaz.length && hasBall) {
    out.multAdd += r.topaz.reduce((a, e) => a + 0.05 * e, 0) * boost;
    fired.add("topaz");
  }
  eff.cdMul = gemCooldownMul(sockets);
  for (const e of r.emerald) {
    if (rng() < Math.min(1, 0.06 * e * boost)) {
      eff.again = true;
      fired.add("emerald");
    }
  }
  if (fired.size && boost > 1) fired.add("diamond");
  eff.sparkle = [...fired].map((k) => GEMS[k].color);
  return eff;
}

// ---- 宝石トイ（DAT-004） ----

export const GEMTOY_MAX_DROPS_PER_ROUND = 3;

export function gemtoyDropChance(level: number): number {
  return (1 + 0.2 * level) / 100;
}
