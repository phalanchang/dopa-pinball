// クラシック版（classic/ の凍結ビルド）を Palcade で遊べるようにする橋渡し。ゲームのコードには触らない。
// build-palcade.mjs が play/classic/ にコピーし、index.html からこのファイルを読ませる（ゲーム本体はこれが動的に読み込む）。
//  - localStorage（Palcade のサンドボックスでは使えない）の代わりに、ベスト記録を palcade.gameservice.save に保存する
//  - ベスト記録が更新されたら Palcade のスコアに送る（値の形は src/ranking.ts の packRanks と同じ）
//  - タイトルに「みんなのランキング」（クラシック版の分）を出す
// クラシック版は凍結なので日本語のまま（新しい版だけが日本語・英語の切り替えを持つ）。
// 値の形は src/ranking.ts と同じ（値 = 新しい版の記録 × 1e7 + クラシック版の記録。記録 = ラウンド × 1e5 + 累計を 100 万で切り捨てた値）
const PACK_BASE = 1e15; // これ未満は「改」の旧形式（ラウンド × 1e12 + 累計）= クラシック版の記録
const LEGACY_ROUND_UNIT = 1e12;
const SCORE_UNIT = 1e6;
const ROUND_UNIT = 1e5;
const VERSION_UNIT = 1e7;
const KEY = "dopa-pinball-best";
const NEW_SAVE_KEY = "dopa-pinball-best_v2";
const encodeRecord = (round, total) =>
  Math.min(Math.max(Math.floor(round), 0), 99) * ROUND_UNIT + Math.min(Math.floor(total / SCORE_UNIT), ROUND_UNIT - 1);
const keyOf = (r) => (r && Number.isFinite(r.round) && Number.isFinite(r.totalScore) ? encodeRecord(r.round, r.totalScore) : 0);
const unpack = (v) =>
  v < PACK_BASE
    ? { newKey: 0, classicKey: encodeRecord(Math.floor(v / LEGACY_ROUND_UNIT), v % LEGACY_ROUND_UNIT) }
    : { newKey: Math.floor((v - PACK_BASE) / VERSION_UNIT), classicKey: (v - PACK_BASE) % VERSION_UNIT };
const decodeRecord = (k) => ({ round: Math.floor(k / ROUND_UNIT), totalScore: (k % ROUND_UNIT) * SCORE_UNIT });

const palcade = await Palcade.init({ startScreen: true });
const { save, scores } = palcade.gameservice;
// 「改」で保存していたベスト（キー best）も、クラシック版のベストとして引き継ぐ
const legacy = await save.get("best");
let best = await save.get("classic-best");
if (keyOf(legacy) > keyOf(best)) best = legacy;

Object.defineProperty(window, "localStorage", {
  configurable: true,
  value: {
    getItem: (k) => (k === KEY && best ? JSON.stringify(best) : null),
    setItem: (k, v) => {
      if (k !== KEY) return;
      best = JSON.parse(v);
      save.set("classic-best", best).catch((e) => console.warn("save failed", e));
      // 新しい版のベストも一緒に送る（どちらも失わない）
      save
        .get(NEW_SAVE_KEY)
        .then((n) => scores.submit(PACK_BASE + keyOf(n) * VERSION_UNIT + encodeRecord(best.round, best.totalScore)))
        .catch((e) => console.warn("score failed", e));
    },
    removeItem: () => {},
    clear: () => {},
  },
});

// キャラを選んで盤面が始まる瞬間をプレイ開始として知らせる
document.addEventListener(
  "click",
  (e) => {
    if (e.target instanceof Element && e.target.closest("[data-char]")) {
      palcade.gameservice.start().catch((err) => console.warn("start failed", err));
    }
  },
  true,
);

// ---- タイトルのランキング欄 ----
const style = document.createElement("style");
style.textContent = `
.rank{margin-top:14px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);text-align:left}
.rank h3{margin:0 0 6px;font-size:14px;color:#fde047;text-align:center;letter-spacing:.05em}
.rank-body{font-size:12px;color:#94a3b8;text-align:center}
.rank ol{list-style:none;margin:0;padding:0;max-height:168px;overflow-y:auto;text-align:left}
.rank li{display:grid;grid-template-columns:22px 1fr auto;gap:8px;padding:3px 4px;border-radius:6px;color:#e2e8f0}
.rank li .pos{font-weight:800;color:#fde047;text-align:center}
.rank li:nth-child(n+4) .pos{color:#94a3b8}
.rank li .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rank li .sc{color:#a7f3d0;font-variant-numeric:tabular-nums}
.rank li.me{background:rgba(244,114,182,.22);outline:1px solid rgba(244,114,182,.6)}`;
document.head.appendChild(style);

async function fillRanking(body) {
  let rows;
  try {
    rows = await scores.top(500);
  } catch (e) {
    console.warn("ranking failed", e);
    body.textContent = "ランキングを読み込めませんでした";
    return;
  }
  const mine = palcade.player.id;
  const entries = rows
    .map((r) => ({ userId: r.userId, name: r.name, key: unpack(r.best).classicKey }))
    .filter((r) => r.key > 0)
    .sort((a, b) => b.key - a.key)
    .slice(0, 10);
  body.textContent = "";
  if (entries.length === 0) {
    body.textContent = "まだ記録がありません。最初の1位になろう！";
    return;
  }
  const ol = document.createElement("ol");
  entries.forEach((r, i) => {
    const d = decodeRecord(r.key);
    const li = document.createElement("li");
    if (r.userId === mine) li.className = "me";
    const pos = Object.assign(document.createElement("span"), { className: "pos", textContent: String(i + 1) });
    const nm = Object.assign(document.createElement("span"), {
      className: "nm",
      textContent: r.userId === mine ? `${r.name} (あなた)` : r.name,
    });
    const sc = Object.assign(document.createElement("span"), {
      className: "sc",
      textContent: `ラウンド ${d.round}・累計 ${d.totalScore.toLocaleString()}`,
    });
    li.append(pos, nm, sc);
    ol.appendChild(li);
  });
  body.appendChild(ol);
}

const overlay = document.getElementById("overlay");
if (overlay) {
  new MutationObserver(() => {
    const card = overlay.querySelector(".card");
    if (!card || !card.querySelector("#btn-start") || card.querySelector(".rank")) return;
    const box = document.createElement("div");
    box.className = "rank";
    box.innerHTML = '<h3>みんなのランキング（クラシック版）</h3><div class="rank-body">読み込み中…</div>';
    card.appendChild(box);
    void fillRanking(box.querySelector(".rank-body"));
  }).observe(overlay, { childList: true });
}

// ゲーム本体を読み込む（このあと palcade.ready() でタイトルを見せる）
await import(window.__CLASSIC_ENTRY__);
await palcade.ready();
