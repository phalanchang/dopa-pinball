// DAT-002 ラン状態と FNC-004 ショップ操作（購入・強化・売却） / FNC-008 配置 / FNC-009 施設 / FNC-010 オートフリッパー
import { CATALOG, KINDS, MAX_LEVEL, type ObjectInstance, type ObjectKind } from "./catalog";
import type { CharacterId } from "./characters";
import {
  FACILITY_MAX_LEVEL,
  type FacilityKind,
  type FacilityLevels,
  facilityCost,
  noFacilities,
} from "./facilities";
import type { Rng } from "./rng";
import {
  AUTO_FLIPPER_PRICE,
  AUTO_SKILL_PRICE,
  BASE_BALLS,
  SELL_RATE,
  extraBallCost,
  rerollCost,
  targetScore,
  upgradeCost,
} from "./rules";
import { type RunStats, emptyStats } from "./stats";

/** 倉庫（盤面から外した状態）のスロット値 */
export const STORAGE = -1;

export interface ShopItem {
  kind: ObjectKind;
  sold: boolean;
}

export interface ShopState {
  items: ShopItem[];
  rerolls: number;
  extraBallsBought: number;
}

export interface RunState {
  character: CharacterId;
  round: number;
  score: number;
  totalScore: number;
  money: number;
  ballsPerRound: number;
  ballsLeft: number;
  /** slot = STORAGE なら倉庫 */
  objects: ObjectInstance[];
  facilities: FacilityLevels;
  autoFlipperOwned: boolean;
  /** CR-013 / FNC-012 オートスキル解放済み */
  autoSkillOwned: boolean;
  shop: ShopState;
  nextId: number;
  slotCount: number;
  /** CR-018 プレイ中の統計（FNC-020） */
  stats: RunStats;
}

const START_LAYOUT: ObjectKind[] = ["bumper", "bumper", "bumper", "coin", "peg", "peg", "peg"];

export function newRun(slotCount: number, character: CharacterId = "mike"): RunState {
  const s: RunState = {
    character,
    round: 1,
    score: 0,
    totalScore: 0,
    money: 0,
    ballsPerRound: BASE_BALLS,
    ballsLeft: BASE_BALLS,
    objects: [],
    facilities: noFacilities(),
    autoFlipperOwned: false,
    autoSkillOwned: false,
    shop: { items: [], rerolls: 0, extraBallsBought: 0 },
    nextId: 1,
    slotCount,
    stats: emptyStats(),
  };
  // CR-014: 開始時の物は定価で買った扱い（売れば定価の 7 割）
  for (const k of START_LAYOUT) place(s, k, CATALOG[k].price);
  return s;
}

/** シロのパッシブ: ショップ価格 20% 引き */
export function price(s: RunState, base: number): number {
  return s.character === "shiro" ? Math.max(1, Math.ceil(base * 0.8)) : base;
}

export function interestCap(s: RunState): number {
  return s.character === "shiro" ? 10 : 5;
}

export function placed(s: RunState): ObjectInstance[] {
  return s.objects.filter((o) => o.slot !== STORAGE);
}

export function stored(s: RunState): ObjectInstance[] {
  return s.objects.filter((o) => o.slot === STORAGE);
}

export function freeSlot(s: RunState): number {
  const used = new Set(placed(s).map((o) => o.slot));
  for (let i = 0; i < s.slotCount; i++) if (!used.has(i)) return i;
  return -1;
}

/** 空きスロットに置く。満杯なら倉庫へ */
export function place(s: RunState, kind: ObjectKind, spent = 0): ObjectInstance {
  const slot = freeSlot(s);
  const o: ObjectInstance = { id: s.nextId++, kind, level: 1, slot: slot < 0 ? STORAGE : slot, spent };
  s.objects.push(o);
  return o;
}

/**
 * CR-002: オブジェクトを別スロット（または倉庫）へ動かす。
 * 占有スロットへ動かしたら入れ替え（相手は元の場所へ。元が倉庫なら相手が倉庫へ）
 */
export function moveObject(s: RunState, id: number, toSlot: number): ActionResult {
  const o = s.objects.find((x) => x.id === id);
  if (!o) return { ok: false, reason: "対象なし" };
  if (toSlot !== STORAGE && (toSlot < 0 || toSlot >= s.slotCount))
    return { ok: false, reason: "置けない場所" };
  if (toSlot === o.slot) return { ok: true };
  if (toSlot !== STORAGE) {
    const other = s.objects.find((x) => x.slot === toSlot);
    if (other) other.slot = o.slot;
  }
  o.slot = toSlot;
  return { ok: true };
}

export function target(s: RunState): number {
  return targetScore(s.round);
}

export function itemPrice(s: RunState, item: ShopItem): number {
  return price(s, CATALOG[item.kind].price);
}

export function rollShop(s: RunState, rng: Rng): void {
  const total = KINDS.reduce((a, k) => a + CATALOG[k].weight, 0);
  s.shop.items = [0, 1, 2].map(() => {
    let r = rng() * total;
    let kind: ObjectKind = KINDS[0];
    for (const k of KINDS) {
      r -= CATALOG[k].weight;
      if (r < 0) {
        kind = k;
        break;
      }
    }
    return { kind, sold: false };
  });
}

export function openShop(s: RunState, rng: Rng): void {
  s.shop.rerolls = 0;
  rollShop(s, rng);
}

export type ActionResult = { ok: true } | { ok: false; reason: string };

export function buyItem(s: RunState, index: number): ActionResult {
  const item = s.shop.items[index];
  if (!item || item.sold) return { ok: false, reason: "売り切れ" };
  const cost = itemPrice(s, item);
  if (s.money < cost) return { ok: false, reason: "お金が足りない" };
  s.money -= cost;
  place(s, item.kind, cost);
  item.sold = true;
  return { ok: true };
}

export function objectUpgradeCost(s: RunState, o: ObjectInstance): number {
  return price(s, upgradeCost(o.kind, o.level));
}

export function upgradeObject(s: RunState, id: number): ActionResult {
  const o = s.objects.find((x) => x.id === id);
  if (!o) return { ok: false, reason: "対象なし" };
  if (o.level >= MAX_LEVEL) return { ok: false, reason: "最大レベル" };
  const cost = objectUpgradeCost(s, o);
  if (s.money < cost) return { ok: false, reason: "お金が足りない" };
  s.money -= cost;
  o.spent += cost;
  o.level++;
  return { ok: true };
}

/** CR-014: 売却額 = 払った額（購入＋強化費）× 70%、切り捨て */
export function sellValue(o: ObjectInstance): number {
  return Math.floor(o.spent * SELL_RATE);
}

/** CR-014: オブジェクトを手放して売却額を所持金に足す（盤上・倉庫どちらでも）。呼び出し側で syncColliders() */
export function sellObject(s: RunState, id: number): ActionResult {
  const i = s.objects.findIndex((x) => x.id === id);
  if (i < 0) return { ok: false, reason: "対象なし" };
  s.money += sellValue(s.objects[i]);
  s.objects.splice(i, 1);
  return { ok: true };
}

export function reroll(s: RunState, rng: Rng): ActionResult {
  const cost = rerollCost(s.shop.rerolls);
  if (s.money < cost) return { ok: false, reason: "お金が足りない" };
  s.money -= cost;
  s.shop.rerolls++;
  rollShop(s, rng);
  return { ok: true };
}

export function extraBallPrice(s: RunState): number {
  return price(s, extraBallCost(s.shop.extraBallsBought));
}

export function buyExtraBall(s: RunState): ActionResult {
  const cost = extraBallPrice(s);
  if (s.money < cost) return { ok: false, reason: "お金が足りない" };
  s.money -= cost;
  s.shop.extraBallsBought++;
  s.ballsPerRound++;
  return { ok: true };
}

export function facilityPrice(s: RunState, kind: FacilityKind): number {
  return price(s, facilityCost(kind, s.facilities[kind]));
}

/** 施設の購入（Lv0→1）と強化 */
export function buyFacility(s: RunState, kind: FacilityKind): ActionResult {
  if (s.facilities[kind] >= FACILITY_MAX_LEVEL) return { ok: false, reason: "最大レベル" };
  const cost = facilityPrice(s, kind);
  if (s.money < cost) return { ok: false, reason: "お金が足りない" };
  s.money -= cost;
  s.facilities[kind]++;
  return { ok: true };
}

export function autoFlipperPrice(s: RunState): number {
  return price(s, AUTO_FLIPPER_PRICE);
}

export function buyAutoFlipper(s: RunState): ActionResult {
  if (s.autoFlipperOwned) return { ok: false, reason: "購入済み" };
  const cost = autoFlipperPrice(s);
  if (s.money < cost) return { ok: false, reason: "お金が足りない" };
  s.money -= cost;
  s.autoFlipperOwned = true;
  return { ok: true };
}

// CR-013 / FNC-012 オートスキル
export function autoSkillPrice(s: RunState): number {
  return price(s, AUTO_SKILL_PRICE);
}

export function buyAutoSkill(s: RunState): ActionResult {
  if (s.autoSkillOwned) return { ok: false, reason: "購入済み" };
  const cost = autoSkillPrice(s);
  if (s.money < cost) return { ok: false, reason: "お金が足りない" };
  s.money -= cost;
  s.autoSkillOwned = true;
  return { ok: true };
}

export function startNextRound(s: RunState): void {
  s.round++;
  s.score = 0;
  s.ballsLeft = s.ballsPerRound;
}
