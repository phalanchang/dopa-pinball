// CR-019 / FNC-022: 初回のスキル案内（吹き出し）を出したかどうか。ブラウザ保存。使えない環境では毎回出る
const KEY = "dopa-pinball-skill-tip";

let seen: boolean | null = null;

/** 一度でもスキルを使ったことがあれば true */
export function skillTipSeen(): boolean {
  if (seen === null) {
    try {
      seen = localStorage.getItem(KEY) === "1";
    } catch {
      seen = false;
    }
  }
  return seen;
}

/** スキルを使ったら呼ぶ。以後は案内を出さない */
export function markSkillTipSeen(): void {
  if (seen === true) return;
  seen = true;
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // 保存できなくてもゲームは続ける（このページを開いている間は出さない）
  }
}
