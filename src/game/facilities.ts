// CR-004 / FNC-009 施設（盤面の決まった場所に建つ常設設備）
// CR-030: ボール上限アップは盤面に物を置かず、盤上のボール上限を上げるだけ
import { t } from "../i18n";
export type FacilityKind = "lift" | "fan" | "kicker" | "ballcap";

export interface FacilityDef {
  kind: FacilityKind;
  name: string;
  price: number;
  color: string;
  describe: (level: number) => string;
}

export const FACILITY_MAX_LEVEL = 5;

export const FACILITIES: Record<FacilityKind, FacilityDef> = {
  lift: {
    kind: "lift",
    get name() {
      return t("fac.lift.name");
    },
    price: 12,
    color: "#34d399",
    describe: (l) => t("fac.lift.desc", { s: liftWait(l).toFixed(1) }),
  },
  fan: {
    kind: "fan",
    get name() {
      return t("fac.fan.name");
    },
    price: 10,
    color: "#93c5fd",
    describe: (l) => t("fac.fan.desc", { f: fanForce(l) }),
  },
  kicker: {
    kind: "kicker",
    get name() {
      return t("fac.kicker.name");
    },
    price: 15,
    color: "#fbbf24",
    describe: (l) => t("fac.kicker.desc", { s: kickerCooldown(l).toFixed(1) }),
  },
  ballcap: {
    kind: "ballcap",
    get name() {
      return t("fac.ballcap.name");
    },
    price: 20,
    color: "#f472b6",
    describe: (l) => t("fac.ballcap.desc", { cap: ballCapOf(l), base: BASE_BALL_CAP }),
  },
};

export const FACILITY_KINDS = Object.keys(FACILITIES) as FacilityKind[];

/** 0 = 未購入 */
export type FacilityLevels = Record<FacilityKind, number>;

export function noFacilities(): FacilityLevels {
  return { lift: 0, fan: 0, kicker: 0, ballcap: 0 };
}

/** 購入（Lv0→1）も強化も同じ式: 基本価格 × 1.8^Lv */
export function facilityCost(kind: FacilityKind, level: number): number {
  return Math.ceil(FACILITIES[kind].price * 1.8 ** level);
}

/** オブジェクトに当たらないまま、この秒数が過ぎたら打ち上げる */
export function liftWait(level: number): number {
  return Math.max(1.2, 4.5 - 0.8 * (level - 1));
}

export function fanForce(level: number): number {
  return 900 + 150 * level;
}

/** CR-030: 施設なしで盤上 200 個。Lv ごとに +100、Lv5 で 700 個 */
export const BASE_BALL_CAP = 200;
export const BALL_CAP_STEP = 100;
export function ballCapOf(level: number): number {
  return BASE_BALL_CAP + BALL_CAP_STEP * level;
}

/** CR-030 オーバードライブ（自己責任）: ボール上限アップ Lv5 のあと、さらに +100 個ずつ最大 OD5 = 1200 個 */
export const OVERDRIVE_MAX_LEVEL = 5;
export const OVERDRIVE_PRICE = 300;
export function overdriveCost(owned: number): number {
  return Math.ceil(OVERDRIVE_PRICE * 1.5 ** owned);
}

/** 盤上のボール上限。OD は上限アップが Lv5 のときだけ効く */
export function ballCapWith(ballcapLevel: number, overdrive: number): number {
  const base = ballCapOf(ballcapLevel);
  return ballcapLevel >= FACILITY_MAX_LEVEL ? base + BALL_CAP_STEP * overdrive : base;
}

export function kickerCooldown(level: number): number {
  return Math.max(1.5, 8 - 1.5 * (level - 1));
}

// 盤面上の配置（論理座標）
export const LIFT_ZONE = { x0: 10, x1: 432, y0: 480, y1: 820 };
/** ワープ先（アーチの下、最上段のスロットより上） */
export const LIFT_EXIT = { x: 221, y: 80 };
export const FAN_ZONES = [
  { x0: 8, x1: 72, y0: 360, y1: 610 },
  { x0: 370, x1: 434, y0: 360, y1: 610 },
];
export const KICKER_POS = { x: 221, y: 772, r: 11 };
