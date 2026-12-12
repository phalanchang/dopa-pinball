// CR-018 プレイ記録と統計ごとのランキング（DAT-007 / FNC-020 / FNC-021）。新版（v2）専用
// ブラウザ保存。使えない環境では記録なしで動く（CR-007 と同じ）
import type { ObjectKind } from "./catalog";
import type { CharacterId } from "./characters";
import { storageKey } from "./version";

/** プレイ中に集計する統計（FNC-020）。RunState.stats に持つ */
export interface RunStats {
  moneyEarned: number;
  cloneScore: number;
  playSec: number;
  bestRoundScore: number;
  maxCombo: number;
  maxBalls: number;
}

export function emptyStats(): RunStats {
  return { moneyEarned: 0, cloneScore: 0, playSec: 0, bestRoundScore: 0, maxCombo: 0, maxBalls: 0 };
}

/** CR-026 オブジェクトの種類ごとの成績（DAT-007。保存しない） */
export interface ObjectStat {
  points: number;
  hits: number;
  money: number;
}

export type ObjectStats = Partial<Record<ObjectKind, ObjectStat>>;

/** CR-026 / FNC-020: 1 回の発動を足す */
export function addObjectStat(s: ObjectStats, kind: ObjectKind, points: number, money: number): void {
  const st = s[kind] ?? { points: 0, hits: 0, money: 0 };
  st.points += points;
  st.hits += 1;
  st.money += money;
  s[kind] = st;
}

/** CR-026: 獲得ポイント → 発動回数 → お金の多い順 */
export function objectRanking(s: ObjectStats): (ObjectStat & { kind: ObjectKind })[] {
  return (Object.entries(s) as [ObjectKind, ObjectStat][])
    .filter(([, v]) => v.hits > 0)
    .map(([kind, v]) => ({ kind, ...v }))
    .sort((a, b) => b.points - a.points || b.hits - a.hits || b.money - a.money);
}

export interface RunRecord extends RunStats {
  version: "v2";
  character: CharacterId;
  round: number;
  totalScore: number;
  endedAt: number;
}

export type StatKey =
  | "round"
  | "totalScore"
  | "moneyEarned"
  | "cloneScore"
  | "playSec"
  | "bestRoundScore"
  | "maxCombo"
  | "maxBalls";

export type Ranks = Partial<Record<StatKey, number>>;

export interface StatDef {
  key: StatKey;
  /** タブの短い名前 */
  tab: string;
  /** 文中の名前 */
  name: string;
  format: (v: number) => string;
}

const num = (v: number) => Math.floor(v).toLocaleString();

export function formatSec(v: number): string {
  const s = Math.floor(v);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export const STATS: StatDef[] = [
  { key: "round", tab: "到達R", name: "到達ラウンド", format: (v) => `R${v}` },
  { key: "totalScore", tab: "ポイント", name: "総合ポイント", format: num },
  { key: "moneyEarned", tab: "お金", name: "稼いだお金", format: (v) => `$${num(v)}` },
  { key: "cloneScore", tab: "分身", name: "分身ポイント", format: num },
  { key: "playSec", tab: "時間", name: "プレイ時間", format: formatSec },
  { key: "bestRoundScore", tab: "1R最高", name: "1ラウンド最高得点", format: num },
  { key: "maxCombo", tab: "コンボ", name: "最大コンボ", format: num },
  { key: "maxBalls", tab: "ボール数", name: "最大同時ボール数", format: num },
];

export const RANK_SIZE = 10;
export const MAX_RUNS = 200;
/** CR-017 版ごとのキー（`dopa-pinball-runs:v2` / `dopa-pinball-totals:v2`） */
const RUNS_KEY = storageKey("runs");
const TOTALS_KEY = storageKey("totals");

export interface Totals {
  plays: number;
  totalScore: number;
  moneyEarned: number;
  cloneScore: number;
  playSec: number;
}

export function emptyTotals(): Totals {
  return { plays: 0, totalScore: 0, moneyEarned: 0, cloneScore: 0, playSec: 0 };
}

/** a が b より上なら負（降順）。到達ラウンドは同じなら総ポイント。同値は早い記録が上 */
function compare(a: RunRecord, b: RunRecord, stat: StatKey): number {
  const d = b[stat] - a[stat];
  if (d !== 0) return d;
  if (stat === "round" && b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
  return a.endedAt - b.endedAt;
}

/** その統計の上位 RANK_SIZE 件（値 0 の記録は載せない） */
export function ranking(runs: RunRecord[], stat: StatKey): RunRecord[] {
  return runs
    .filter((r) => r[stat] > 0)
    .sort((a, b) => compare(a, b, stat))
    .slice(0, RANK_SIZE);
}

/** 記録を加えた一覧と rec の順位。上限を超えたら、どの統計でも上位に入っていない古い物から捨てる */
export function addRun(runs: RunRecord[], rec: RunRecord): { runs: RunRecord[]; ranks: Ranks } {
  let all = [...runs, rec];
  if (all.length > MAX_RUNS) {
    const keep = new Set<RunRecord>();
    for (const s of STATS) for (const r of ranking(all, s.key)) keep.add(r);
    const drop = new Set(
      all
        .filter((r) => !keep.has(r))
        .sort((a, b) => a.endedAt - b.endedAt)
        .slice(0, all.length - MAX_RUNS),
    );
    all = all.filter((r) => !drop.has(r));
  }
  const ranks: Ranks = {};
  for (const s of STATS) {
    const i = ranking(all, s.key).indexOf(rec);
    if (i >= 0) ranks[s.key] = i + 1;
  }
  return { runs: all, ranks };
}

export function addTotals(t: Totals, rec: RunRecord): Totals {
  return {
    plays: t.plays + 1,
    totalScore: t.totalScore + rec.totalScore,
    moneyEarned: t.moneyEarned + rec.moneyEarned,
    cloneScore: t.cloneScore + rec.cloneScore,
    playSec: t.playSec + rec.playSec,
  };
}

export function loadRuns(): RunRecord[] {
  try {
    const raw = localStorage.getItem(RUNS_KEY);
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? (v as RunRecord[]) : [];
  } catch {
    return [];
  }
}

export function loadTotals(): Totals {
  try {
    const raw = localStorage.getItem(TOTALS_KEY);
    return raw ? { ...emptyTotals(), ...(JSON.parse(raw) as Totals) } : emptyTotals();
  } catch {
    return emptyTotals();
  }
}

/** 保存して、この記録が各統計で何位に入ったかを返す（保存に失敗しても順位は返す） */
export function saveRun(rec: RunRecord): Ranks {
  const { runs, ranks } = addRun(loadRuns(), rec);
  try {
    localStorage.setItem(RUNS_KEY, JSON.stringify(runs));
    localStorage.setItem(TOTALS_KEY, JSON.stringify(addTotals(loadTotals(), rec)));
  } catch {
    // 保存できなくてもゲームは続ける
  }
  return ranks;
}
