// SCR-002（CR-012）: 効果の説明文の「今 → 次」表示

/**
 * 「今の説明」と「次の説明」を見比べ、変わる数字だけを「今 → 次」で強調した 1 文にする（CR-012）。
 * 文の形が違うときは「今 → 次」をそのまま並べる
 */
export function diffDescribe(now: string, next: string): string {
  const num = /\d+(?:\.\d+)?/g;
  const a = now.split(num);
  const b = next.split(num);
  const na = now.match(num) ?? [];
  const nb = next.match(num) ?? [];
  if (a.length !== b.length || a.some((t, i) => t !== b[i])) return `${now} → <b class="chg">${next}</b>`;
  let out = a[0];
  na.forEach((n, i) => {
    out += n === nb[i] ? n : `<b class="chg">${n} → ${nb[i]}</b>`;
    out += a[i + 1];
  });
  return out;
}
