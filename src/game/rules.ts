// FNC-003 ラウンド進行・経済の式（純関数）
import { CATALOG, type ObjectKind } from "./catalog";

export const BASE_BALLS = 3;
export const CLEAR_BONUS = 5;
export const COMBO_WINDOW = 1.2;
/** 目標到達時に残っている（未発射の）ボール 1 個あたりのお金 */
export const LEFTOVER_BALL_BONUS = 2;
/** CR-003: 倍率ピンを育てる意味を残すため ×20 まで */
export const MAX_BALL_MULT = 20;
/**
 * CR-001: ブラウザが固まらないための安全弁（QST-001）。
 * CR-030: 実際の上限は施設「ボール上限アップ」（200〜700 個）とオーバードライブ（〜1200 個）で決まり、これはその最大値
 */
export const SAFETY_MAX_BALLS = 1200;
/** CR-007: このラウンドから制限時間あり */
export const TIME_LIMIT_FROM_ROUND = 10;
export const TIME_LIMIT_SEC = 60;
export const AUTO_FLIPPER_PRICE = 20;
/** CR-014: 売却で戻る割合（払った額に対して） */
export const SELL_RATE = 0.7;
/** CR-013 / FNC-012 オートスキルの解放価格（一度きり） */
export const AUTO_SKILL_PRICE = 25;

export function targetScore(round: number): number {
  return Math.round((300 * 1.75 ** (round - 1)) / 10) * 10;
}

/** 制限時間（秒）。制限なしは null */
export function timeLimit(round: number): number | null {
  return round >= TIME_LIMIT_FROM_ROUND ? TIME_LIMIT_SEC : null;
}

/** 所持金 5 ごとに +1、上限 cap（通常 5） */
export function interest(money: number, cap = 5): number {
  return Math.min(cap, Math.floor(money / 5));
}

export function clearReward(money: number, cap = 5): number {
  return CLEAR_BONUS + interest(money, cap);
}

/** CR-003: Lv が上がるほど急激に高くなる（基本価格 × Lv × 1.35^(Lv−1)） */
export function upgradeCost(kind: ObjectKind, level: number): number {
  return Math.ceil(CATALOG[kind].price * level * 1.35 ** (level - 1));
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
