// DAT-001 オブジェクトカタログ（ここが正）
import type { GemInstance } from "./gems";
export type ObjectKind = "peg" | "bumper" | "coin" | "mult" | "lucky" | "bomb" | "zap" | "split" | "gemtoy";

export interface ObjectDef {
  kind: ObjectKind;
  name: string;
  price: number;
  radius: number;
  /** 抽選の重み（大きいほど出やすい） */
  weight: number;
  color: string;
  /** Lv を受けて説明文を返す */
  describe: (level: number) => string;
}

export const MAX_LEVEL = 30;

/** ラッキー7 の当たり確率（Lv が上がっても 100% に届かない） */
export function luckyChance(level: number): number {
  return 1 - 0.9 ** level;
}

export const CATALOG: Record<ObjectKind, ObjectDef> = {
  peg: {
    kind: "peg",
    name: "ピン",
    price: 2,
    radius: 10,
    weight: 10,
    color: "#7dd3fc",
    describe: (l) => `+${5 * l} 点`,
  },
  bumper: {
    kind: "bumper",
    name: "バンパー",
    price: 4,
    radius: 22,
    weight: 9,
    color: "#f472b6",
    describe: (l) => `+${10 * l} 点・強く弾く`,
  },
  coin: {
    kind: "coin",
    name: "コインバンパー",
    price: 5,
    radius: 18,
    weight: 8,
    color: "#facc15",
    describe: (l) => `+${l} お金`,
  },
  mult: {
    kind: "mult",
    name: "倍率ピン",
    price: 6,
    radius: 12,
    weight: 6,
    color: "#a78bfa",
    describe: (l) => `このボールの倍率 +${(0.1 * l).toFixed(1)}`,
  },
  lucky: {
    kind: "lucky",
    name: "ラッキー7",
    price: 5,
    radius: 16,
    weight: 6,
    color: "#34d399",
    describe: (l) => `${Math.round(luckyChance(l) * 100)}% で JACKPOT（+${100 * l} 点・+3 お金）`,
  },
  bomb: {
    kind: "bomb",
    name: "ボム",
    price: 7,
    radius: 18,
    weight: 5,
    color: "#fb923c",
    describe: (l) => `+${30 * l} 点・周囲を連鎖発動`,
  },
  zap: {
    kind: "zap",
    name: "稲妻",
    price: 8,
    radius: 16,
    weight: 4,
    color: "#22d3ee",
    describe: (l) => `+${15 * l} 点・${1 + l} 個へ放電`,
  },
  split: {
    kind: "split",
    name: "分裂",
    price: 8,
    radius: 16,
    weight: 3,
    color: "#f87171",
    describe: (l) => `ボールが増える（CT ${(4 / l).toFixed(1)} 秒）`,
  },
  // CR-015 / DAT-004: めちゃレアで高価。当たると低確率で宝石を落とす
  gemtoy: {
    kind: "gemtoy",
    name: "宝石トイ",
    price: 45,
    radius: 18,
    weight: 1,
    color: "#f0abfc",
    describe: (l) => `+${20 * l} 点・${(1 + 0.2 * l).toFixed(1)}% で宝石が落ちる`,
  },
};

export const KINDS = Object.keys(CATALOG) as ObjectKind[];

export interface ObjectInstance {
  id: number;
  kind: ObjectKind;
  level: number;
  slot: number;
  /** CR-015: 宝石ソケット（長さ = ソケット数、null = 空き）。省略は 0 個 */
  sockets?: (GemInstance | null)[];
  /** CR-014: このオブジェクトに払ったお金の累計（購入額＋強化費）。開始時の物は 0。売却額の元 */
  spent: number;
}
