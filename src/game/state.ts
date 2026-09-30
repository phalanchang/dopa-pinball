// DAT-002 ラン状態と FNC-004 ショップ操作
import { CATALOG, KINDS, MAX_LEVEL, type ObjectInstance, type ObjectKind } from "./catalog";
import type { Rng } from "./rng";
import { BASE_BALLS, extraBallCost, rerollCost, targetScore, upgradeCost } from "./rules";

export interface ShopItem {
  kind: ObjectKind;
  price: number;
  sold: boolean;
}

export interface ShopState {
  items: ShopItem[];
  rerolls: number;
  extraBallsBought: number;
}

export interface RunState {
  round: number;
  score: number;
  totalScore: number;
  money: number;
  ballsPerRound: number;
  ballsLeft: number;
  objects: ObjectInstance[];
  shop: ShopState;
  nextId: number;
  slotCount: number;
}

const START_LAYOUT: ObjectKind[] = ["bumper", "bumper", "bumper", "coin", "peg", "peg", "peg"];

export function newRun(slotCount: number): RunState {
  const s: RunState = {
    round: 1,
    score: 0,
    totalScore: 0,
    money: 0,
    ballsPerRound: BASE_BALLS,
    ballsLeft: BASE_BALLS,
    objects: [],
    shop: { items: [], rerolls: 0, extraBallsBought: 0 },
    nextId: 1,
    slotCount,
  };
  for (const k of START_LAYOUT) place(s, k);
  return s;
}

export function freeSlot(s: RunState): number {
  const used = new Set(s.objects.map((o) => o.slot));
  for (let i = 0; i < s.slotCount; i++) if (!used.has(i)) return i;
  return -1;
}

export function place(s: RunState, kind: ObjectKind): ObjectInstance | null {
  const slot = freeSlot(s);
  if (slot < 0) return null;
  const o: ObjectInstance = { id: s.nextId++, kind, level: 1, slot };
  s.objects.push(o);
  return o;
}

export function target(s: RunState): number {
  return targetScore(s.round);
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
    return { kind, price: CATALOG[kind].price, sold: false };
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
  if (s.money < item.price) return { ok: false, reason: "お金が足りない" };
  if (freeSlot(s) < 0) return { ok: false, reason: "盤面がいっぱい" };
  s.money -= item.price;
  place(s, item.kind);
  item.sold = true;
  return { ok: true };
}

export function canUpgrade(s: RunState, o: ObjectInstance): boolean {
  return o.level < MAX_LEVEL && s.money >= upgradeCost(o.kind, o.level);
}

export function upgradeObject(s: RunState, id: number): ActionResult {
  const o = s.objects.find((x) => x.id === id);
  if (!o) return { ok: false, reason: "対象なし" };
  if (o.level >= MAX_LEVEL) return { ok: false, reason: "最大レベル" };
  const cost = upgradeCost(o.kind, o.level);
  if (s.money < cost) return { ok: false, reason: "お金が足りない" };
  s.money -= cost;
  o.level++;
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

export function buyExtraBall(s: RunState): ActionResult {
  const cost = extraBallCost(s.shop.extraBallsBought);
  if (s.money < cost) return { ok: false, reason: "お金が足りない" };
  s.money -= cost;
  s.shop.extraBallsBought++;
  s.ballsPerRound++;
  return { ok: true };
}

export function startNextRound(s: RunState): void {
  s.round++;
  s.score = 0;
  s.ballsLeft = s.ballsPerRound;
}
