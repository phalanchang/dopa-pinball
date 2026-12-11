// CR-007 到達ラウンドのベスト記録（ブラウザ保存。使えない環境では記録なしで動く）
// CR-017 / FNC-019 版ごとに別キー。クラシックの `dopa-pinball-best` は読まない（ランキング別）
import type { CharacterId } from "./characters";
import { storageKey } from "./version";

export interface BestRecord {
  round: number;
  totalScore: number;
  character: CharacterId;
}

export const KEY = storageKey("best");

export function loadBest(): BestRecord | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as BestRecord) : null;
  } catch {
    return null;
  }
}

/** 記録を更新したら true */
export function submitBest(rec: BestRecord): boolean {
  const cur = loadBest();
  const better =
    !cur || rec.round > cur.round || (rec.round === cur.round && rec.totalScore > cur.totalScore);
  if (!better) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify(rec));
  } catch {
    // 保存できなくてもゲームは続ける
  }
  return true;
}
