// DAT-001 オブジェクトカタログ（ここが正）
import { t } from "../i18n";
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
    get name() {
      return t("obj.peg.name");
    },
    price: 2,
    radius: 10,
    weight: 10,
    color: "#7dd3fc",
    describe: (l) => t("obj.peg.desc", { n: 5 * l }),
  },
  bumper: {
    kind: "bumper",
    get name() {
      return t("obj.bumper.name");
    },
    price: 4,
    radius: 22,
    weight: 9,
    color: "#f472b6",
    describe: (l) => t("obj.bumper.desc", { n: 10 * l }),
  },
  coin: {
    kind: "coin",
    get name() {
      return t("obj.coin.name");
    },
    price: 5,
    radius: 18,
    weight: 8,
    color: "#facc15",
    describe: (l) => t("obj.coin.desc", { n: l }),
  },
  mult: {
    kind: "mult",
    get name() {
      return t("obj.mult.name");
    },
    price: 6,
    radius: 12,
    weight: 6,
    color: "#a78bfa",
    describe: (l) => t("obj.mult.desc", { n: (0.1 * l).toFixed(1) }),
  },
  lucky: {
    kind: "lucky",
    get name() {
      return t("obj.lucky.name");
    },
    price: 5,
    radius: 16,
    weight: 6,
    color: "#34d399",
    describe: (l) => t("obj.lucky.desc", { p: Math.round(luckyChance(l) * 100), pts: 100 * l }),
  },
  bomb: {
    kind: "bomb",
    get name() {
      return t("obj.bomb.name");
    },
    price: 7,
    radius: 18,
    weight: 5,
    color: "#fb923c",
    describe: (l) => t("obj.bomb.desc", { n: 30 * l }),
  },
  zap: {
    kind: "zap",
    get name() {
      return t("obj.zap.name");
    },
    price: 8,
    radius: 16,
    weight: 4,
    color: "#22d3ee",
    describe: (l) => t("obj.zap.desc", { n: 15 * l, k: 1 + l }),
  },
  split: {
    kind: "split",
    get name() {
      return t("obj.split.name");
    },
    price: 8,
    radius: 16,
    weight: 3,
    color: "#f87171",
    describe: (l) => t("obj.split.desc", { s: (4 / l).toFixed(1) }),
  },
  // CR-015 / DAT-004: めちゃレアで高価。当たると低確率で宝石を落とす
  gemtoy: {
    kind: "gemtoy",
    get name() {
      return t("obj.gemtoy.name");
    },
    price: 45,
    radius: 18,
    weight: 1,
    color: "#f0abfc",
    describe: (l) => t("obj.gemtoy.desc", { n: 20 * l, p: (1 + 0.2 * l).toFixed(1) }),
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
