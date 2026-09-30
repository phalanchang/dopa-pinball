// FNC-003 ラウンド進行・経済の式（純関数）
import { CATALOG, type ObjectKind } from "./catalog";

export const BASE_BALLS = 3;
export const CLEAR_BONUS = 5;
export const COMBO_WINDOW = 1.2;
/** 目標到達時に残っている（未発射の）ボール 1 個あたりのお金 */
export const LEFTOVER_BALL_BONUS = 2;
export const MAX_BALL_MULT = 5;

export function targetScore(round: number): number {
  return Math.round((300 * 1.75 ** (round - 1)) / 10) * 10;
}

/** 所持金 5 ごとに +1、上限 5 */
export function interest(money: number): number {
  return Math.min(5, Math.floor(money / 5));
}

export function clearReward(money: number): number {
  return CLEAR_BONUS + interest(money);
}

export function upgradeCost(kind: ObjectKind, level: number): number {
  return CATALOG[kind].price * level;
}

export function rerollCost(rerollsThisShop: number): number {
  return 2 + rerollsThisShop;
}

export function extraBallCost(bought: number): number {
  return 10 * 2 ** bought;
}

export function comboMultiplier(combo: number): number {
  return 1 + 0.05 * Math.min(combo, 60);
}

export function points(base: number, ballMult: number, combo: number): number {
  return Math.round(base * ballMult * comboMultiplier(combo));
}
