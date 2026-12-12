// 「みんなのランキング」: Palcade のスコア（プロジェクトで 1 つ・1 人に最高値が 1 つ）を使う。
// 1 つの数値に、新しい版とクラシック版の両方のベスト記録を詰める（両方の表に名前が載る）:
//   値 = 新しい版の記録 × 1e7 + クラシック版の記録
//   記録 = 到達ラウンド（99 まで）× 1e5 + 累計スコアを 100 万で切り捨てた値（99999 まで）
// 以前公開していた「ドーパミン・ピンボール改」の値（ラウンド × 1e12 + 累計）は PACK_BASE 未満なので、
// クラシック版の記録として読む。保存データ `best` も、クラシック版のベストとして一緒に送る（引き継ぎ）。
// どちらの記録が良くなっても値は大きくなるので、Palcade が残す「最高値」に最新の両方が入る。
// 表示のとき全員分を取り、版ごとに並べ替える（累計スコアは 100 万単位に丸まる）。
// ※クラシック版側の同じ式が scripts/classic-shim.js にある。変えるときは両方そろえること。
import { loadBest } from "./game/records";

type ScoresApi = {
  submit(score: number): Promise<unknown>;
  top(n?: number): Promise<unknown>;
};
type SaveApi = { get(key: string): Promise<unknown> };

export interface RankEntry {
  userId: string;
  name: string;
  round: number;
  totalScore: number;
}

/** 新しい詰め方の値はこれ以上（これ未満は「改」の旧形式） */
const PACK_BASE = 1e15;
const LEGACY_ROUND_UNIT = 1e12;
const SCORE_UNIT = 1e6;
const ROUND_UNIT = 1e5;
const VERSION_UNIT = 1e7;
/** 全員分として取る件数（これを超える人数になると、下位の人が表に出ないことがある） */
const FETCH_LIMIT = 500;
const CLASSIC_SAVE_KEY = "classic-best";
const LEGACY_SAVE_KEY = "best";

/** 到達ラウンドと累計スコアから、1 つの版の記録（0 は記録なし） */
export function encodeRecord(round: number, totalScore: number): number {
  const r = Math.min(Math.max(Math.floor(round), 0), 99);
  const m = Math.min(Math.floor(totalScore / SCORE_UNIT), ROUND_UNIT - 1);
  return r * ROUND_UNIT + Math.max(m, 0);
}

export function decodeRecord(key: number): { round: number; totalScore: number } {
  return { round: Math.floor(key / ROUND_UNIT), totalScore: (key % ROUND_UNIT) * SCORE_UNIT };
}

export function packRanks(newKey: number, classicKey: number): number {
  return PACK_BASE + newKey * VERSION_UNIT + classicKey;
}

export function unpackRanks(value: number): { newKey: number; classicKey: number } {
  if (value < PACK_BASE) {
    // 旧形式: クラシック版の記録
    return {
      newKey: 0,
      classicKey: encodeRecord(Math.floor(value / LEGACY_ROUND_UNIT), value % LEGACY_ROUND_UNIT),
    };
  }
  const v = value - PACK_BASE;
  return { newKey: Math.floor(v / VERSION_UNIT), classicKey: v % VERSION_UNIT };
}

type Rec = { round: number; totalScore: number } | null | undefined;
const keyOf = (r: Rec): number =>
  r && Number.isFinite(r.round) && Number.isFinite(r.totalScore) ? encodeRecord(r.round, r.totalScore) : 0;

let scores: ScoresApi | null = null;
let save: SaveApi | null = null;
let myId = "";

export function installRanking(api: ScoresApi, saveApi: SaveApi, playerId: string): void {
  scores = api;
  save = saveApi;
  myId = playerId;
}

/** 新しい版のベストを、保存してあるクラシック版のベストと一緒に送る */
export async function submitRank(round: number, totalScore: number): Promise<void> {
  if (!scores) return;
  const best = loadBest();
  const newKey = Math.max(
    encodeRecord(round, totalScore),
    best ? encodeRecord(best.round, best.totalScore) : 0,
  );
  const c = (await save?.get(CLASSIC_SAVE_KEY)) as Rec;
  const old = (await save?.get(LEGACY_SAVE_KEY)) as Rec;
  await scores.submit(packRanks(newKey, Math.max(keyOf(c), keyOf(old))));
}

/** 新しい版の上位 n 人。取れなければ null */
export async function fetchRanking(n = 10): Promise<{ entries: RankEntry[]; myId: string } | null> {
  if (!scores) return null;
  try {
    const rows = (await scores.top(FETCH_LIMIT)) as { userId: string; name: string; best: number }[];
    const entries = rows
      .map((r) => ({ userId: r.userId, name: r.name, key: unpackRanks(r.best).newKey }))
      .filter((r) => r.key > 0)
      .sort((a, b) => b.key - a.key)
      .slice(0, n)
      .map((r) => ({ userId: r.userId, name: r.name, ...decodeRecord(r.key) }));
    return { myId, entries };
  } catch (e) {
    console.warn("ranking failed", e);
    return null;
  }
}
