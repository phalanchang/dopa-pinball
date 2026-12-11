// FNC-002 オブジェクト効果の計算（純関数。演出と適用は game.ts）
import { type ObjectKind, luckyChance } from "./catalog";
import type { Rng } from "./rng";

export interface HitOutcome {
  /** 倍率適用前の基礎点 */
  base: number;
  money: number;
  multAdd: number;
  jackpot: boolean;
  special: "bomb" | "zap" | "split" | "gem" | null;
}

/** 発動後、同じオブジェクトが再発動できるまでの秒数 */
export function cooldown(kind: ObjectKind, level: number): number {
  switch (kind) {
    case "bomb":
      return 1.5;
    case "split":
      return 4 / level;
    case "gemtoy":
      return 2;
    case "zap":
      return 0.5;
    case "coin":
      return 0.6;
    default:
      return 0.08;
  }
}

/**
 * CR-009: 点・倍率だけのオブジェクトは「ボール × オブジェクト」単位で再発動を制限する
 * （オブジェクト単位だとボールが大量のとき大半の接触が捨てられる）。
 * お金・特殊効果を持つものは経済と連鎖を守るためオブジェクト単位のまま
 */
export function perBallCooldown(kind: ObjectKind): boolean {
  return kind === "peg" || kind === "bumper" || kind === "mult";
}

export const BOMB_RADIUS = 120;

export function computeHit(kind: ObjectKind, level: number, rng: Rng): HitOutcome {
  const o: HitOutcome = { base: 0, money: 0, multAdd: 0, jackpot: false, special: null };
  switch (kind) {
    case "peg":
      o.base = 5 * level;
      break;
    case "bumper":
      o.base = 10 * level;
      break;
    case "coin":
      o.base = 5;
      o.money = level;
      break;
    case "mult":
      o.base = 5;
      o.multAdd = 0.1 * level;
      break;
    case "lucky":
      o.base = 7;
      if (rng() < luckyChance(level)) {
        o.jackpot = true;
        o.base += 100 * level;
        o.money = 3;
      }
      break;
    case "bomb":
      o.base = 30 * level;
      o.special = "bomb";
      break;
    case "zap":
      o.base = 15 * level;
      o.special = "zap";
      break;
    case "split":
      o.base = 10;
      o.special = "split";
      break;
    case "gemtoy":
      o.base = 20 * level;
      o.special = "gem";
      break;
  }
  return o;
}

/** 稲妻の放電先の数 */
export function zapTargets(level: number): number {
  return 1 + level;
}
