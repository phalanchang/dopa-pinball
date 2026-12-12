// 画面キャプチャ集（CR-012）: いろいろな状態の画面を撮って docs/assets/captures/ に置く。
// 見た目を直すときの「直す前」の資料。画面を変えたら `pnpm captures` で撮り直す。
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Page, expect, test } from "@playwright/test";
import type { ObjectKind } from "../../src/game/catalog";
import "../e2e/helpers";

const OUT =
  process.env.CAPTURE_OUT ?? join(dirname(fileURLToPath(import.meta.url)), "../../docs/assets/captures");

interface Setup {
  money: number;
  round?: number;
  /** [種類, Lv, 倉庫か] を並べた盤面（省略時は初期配置） */
  objects?: [ObjectKind, number, boolean?][];
  facilities?: { lift: number; fan: number; kicker: number; ballcap?: number };
  auto?: boolean;
  /** 商品 3 枠 */
  items?: { kind: ObjectKind; sold: boolean; sockets?: number }[];
}

const MID: [ObjectKind, number, boolean?][] = [
  ["bumper", 4],
  ["bumper", 3],
  ["bumper", 2],
  ["coin", 3],
  ["peg", 2],
  ["peg", 2],
  ["peg", 1],
  ["mult", 2],
  ["lucky", 1],
  ["bomb", 1],
];

const LATE: [ObjectKind, number, boolean?][] = [
  ["bumper", 30],
  ["bumper", 18],
  ["bumper", 12],
  ["coin", 14],
  ["coin", 9],
  ["mult", 11],
  ["mult", 7],
  ["lucky", 8],
  ["bomb", 6],
  ["zap", 5],
  ["split", 4],
  ["peg", 9],
  ["peg", 6],
  ["zap", 2],
  ["split", 1],
  ["peg", 3, true],
  ["peg", 1, true],
  ["coin", 2, true],
  ["bomb", 1, true],
];

const shots: { file: string; label: string; note: string }[] = [];
let n = 0;

async function shot(page: Page, project: string, name: string, label: string, note = ""): Promise<void> {
  n += 1;
  const file = `${String(n).padStart(2, "0")}-${name}.jpg`;
  mkdirSync(join(OUT, project), { recursive: true });
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(OUT, project, file), type: "jpeg", quality: 82 });
  shots.push({ file, label, note });
}

async function boot(page: Page, char = "mike"): Promise<void> {
  await page.goto("/?debug");
  await page.click("#btn-start");
  await page.click(`[data-char='${char}']`);
  await expect(page.locator("#overlay")).not.toHaveClass(/show/);
}

/** 盤面・所持金などを作る（プレイ中に呼ぶ） */
async function arrange(page: Page, s: Setup): Promise<void> {
  await page.evaluate((s) => {
    const g = window.__pinball;
    const run = g.run;
    if (s.round) run.round = s.round;
    if (s.objects) {
      let slot = 0;
      run.objects = s.objects.map(([kind, level, store], i) => ({
        id: i + 1,
        kind,
        level,
        slot: store ? -1 : slot++,
        spent: 0,
      }));
      run.nextId = run.objects.length + 1;
    }
    if (s.facilities) run.facilities = { ballcap: 0, ...s.facilities };
    if (s.auto) run.autoFlipperOwned = true;
    g.syncColliders();
  }, s);
}

/** ラウンドをクリア扱いにしてショップを開く */
async function openShop(page: Page, s: Setup): Promise<void> {
  await arrange(page, s);
  await page.evaluate(() => window.__pinball.debugForceEnd(true));
  await page.evaluate((s) => {
    window.__pinball.run.money = s.money;
  }, s);
  await page.click("#btn-shop");
  await expect(page.locator(".tabs")).toBeVisible();
  if (s.items) {
    await page.evaluate((items) => {
      window.__pinball.run.shop.items = items;
    }, s.items);
    // 作り直させる（強化タブを押し直す）
    await page.click("[data-tab='shop']");
  }
}

test("画面キャプチャ集", async ({ page }, info) => {
  const P = info.project.name;
  n = 0;
  shots.length = 0;

  // ---- タイトル・キャラ選択 ----
  await page.goto("/?debug");
  await expect(page.locator("#btn-start")).toBeVisible();
  await shot(page, P, "title", "タイトル");
  await page.click("#btn-start");
  await expect(page.locator(".char-opt")).toHaveCount(4);
  await shot(page, P, "select", "キャラ選択");

  // ---- プレイ ----
  await page.click("[data-char='kuro']");
  await shot(page, P, "play-start", "プレイ開始（R1・発射前）");
  await page.evaluate(() => {
    const g = window.__pinball;
    g.skillCharge = 1;
    g.run.score = 320;
    g.run.money = 14;
  });
  await page.keyboard.press("KeyS");
  await page.waitForTimeout(900);
  await shot(page, P, "play-skill", "プレイ中（スキル発動・多球）", "クロのスキルでボールが降っている");
  await page.evaluate(() => window.__pinball.debugForceEnd(true));
  await shot(page, P, "result-clear", "ラウンドクリア");

  // ---- ショップ: 序盤 ----
  await boot(page);
  await openShop(page, { money: 0 });
  await page.evaluate(() => {
    window.__pinball.run.money = 0;
  });
  await page.click("[data-tab='shop']");
  await shot(page, P, "shop-r1-poor", "ショップ R1・所持金 $0", "何も買えない・強化できない");

  await boot(page);
  await openShop(page, {
    money: 12,
    items: [
      { kind: "coin", sold: false },
      { kind: "lucky", sold: false },
      { kind: "bomb", sold: false },
    ],
  });
  await shot(page, P, "shop-r1-some", "ショップ R1・所持金 $12", "一部だけ買える／強化できる（▲）");

  // ---- ショップ: 中盤 ----
  await boot(page);
  await openShop(page, {
    money: 85,
    round: 4,
    objects: MID,
    items: [
      { kind: "coin", sold: false, sockets: 1 },
      { kind: "mult", sold: true },
      { kind: "bumper", sold: false, sockets: 2 },
    ],
  });
  await shot(
    page,
    P,
    "shop-mid",
    "ショップ R4・所持金 $85",
    "商品 1 つ売り切れ・ソケット付き（●×n・ランク名）・オブジェクト 10 個",
  );
  // オブジェクトをタップして強化（情報行が出る）
  const box = await page.locator("#editor").boundingBox();
  const pos = await page.evaluate(() => {
    const o = window.__pinball.run.objects[0];
    return window.__slots[o.slot];
  });
  if (box) {
    const sc = box.width / 480;
    await page.mouse.click(box.x + pos.x * sc, box.y + (pos.y - 70) * sc);
  }
  await shot(
    page,
    P,
    "shop-mid-upgraded",
    "ショップ R4・タップで強化した直後",
    "情報行に選んだオブジェクトの説明",
  );
  await page.click("[data-tab='facility']");
  await shot(page, P, "shop-facility-none", "施設タブ・未建設");

  // ---- ショップ: 終盤 ----
  await boot(page, "shiro");
  await openShop(page, {
    money: 48250,
    round: 12,
    objects: LATE,
    facilities: { lift: 3, fan: 5, kicker: 1 },
    auto: true,
    items: [
      { kind: "split", sold: false },
      { kind: "zap", sold: false },
      { kind: "bumper", sold: true },
    ],
  });
  await shot(
    page,
    P,
    "shop-late-rich",
    "ショップ R12・所持金 $48,250",
    "盤面満杯＋倉庫 4 個・高 Lv・Lv30（MAX）あり・シロ（2 割引）",
  );
  await page.evaluate(() => {
    window.__pinball.run.money = 3;
  });
  await page.click("[data-tab='shop']");
  await shot(page, P, "shop-late-poor", "ショップ R12・所持金 $3", "盤面満杯で何も強化できない");
  await page.evaluate(() => {
    window.__pinball.run.money = 48250;
  });
  await page.click("[data-tab='shop']");
  await page.click("[data-tab='facility']");
  await shot(
    page,
    P,
    "shop-facility-built",
    "施設タブ・建設済み",
    "リフト Lv3・ファン MAX・キッカー Lv1・オート解放済み",
  );

  // ---- 終盤のプレイ・終了画面 ----
  await page.click("#btn-next");
  await page.waitForTimeout(300);
  await shot(page, P, "play-late", "プレイ R13（制限時間あり・施設あり）");
  await page.evaluate(() => {
    const g = window.__pinball;
    if (g.timeLeft !== null) g.timeLeft = 8;
    g.run.score = Math.floor(g.run.score * 0.5) + 12345;
  });
  await page.waitForTimeout(300);
  await shot(page, P, "play-late-hurry", "プレイ R13（残り 10 秒を切った）");
  await page.evaluate(() => window.__pinball.debugForceEnd(false));
  await shot(page, P, "gameover", "ゲームオーバー");

  // ---- ショップ: ドラッグ中（CR-021）。番号がずれないよう最後に撮る ----
  await boot(page);
  await openShop(page, { money: 85, round: 4, objects: MID });
  const eb = await page.locator("#editor").boundingBox();
  const pts = await page.evaluate(() => {
    const run = window.__pinball.run;
    const used = new Set(run.objects.map((o) => o.slot));
    const free = window.__slots.findIndex((_, i) => !used.has(i));
    return { from: window.__slots[run.objects[0].slot], to: window.__slots[free] };
  });
  if (eb) {
    const sc = eb.width / 480;
    const at = (p: { x: number; y: number }) => [eb.x + p.x * sc, eb.y + (p.y - 70) * sc] as const;
    await page.mouse.move(...at(pts.from));
    await page.mouse.down();
    await page.mouse.move(...at({ x: (pts.from.x + pts.to.x) / 2, y: (pts.from.y + pts.to.y) / 2 }), {
      steps: 4,
    });
    await page.mouse.move(...at(pts.to), { steps: 4 });
    await shot(
      page,
      P,
      "shop-drag",
      "ショップ・ドラッグ中（空きスロットの上）",
      "置ける先が光り、上端に「ここに置く」",
    );
    await page.mouse.move(...at(pts.from), { steps: 4 });
    await page.mouse.up();
  }

  // ---- ショップ: 宝石・スキルタブ（CR-024: どのタブでも枠の大きさとリロールの位置が同じ）。番号がずれないよう最後に撮る ----
  await page.click("[data-tab='gem']");
  await shot(page, P, "shop-gem", "宝石タブ", "枠の大きさ・リロールの位置は強化タブと同じ（CR-024）");
  await page.click("[data-tab='skill']");
  await shot(page, P, "shop-skill", "スキルタブ", "枠の大きさ・リロールの位置は強化タブと同じ（CR-024）");

  // ---- 一覧ページ ----
  writeFileSync(join(OUT, P, "shots.json"), `${JSON.stringify(shots, null, 1)}\n`);
  writeIndex();
});

function writeIndex(): void {
  const devices: [string, string][] = [
    ["phone", "スマホ（390×844・iPhone 相当）"],
    ["pc", "PC（1280×720）"],
  ];
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  let body = "";
  let nav = "";
  for (const [dev, title] of devices) {
    let list: { file: string; label: string; note: string }[] = [];
    try {
      list = readdirSync(join(OUT, dev)).includes("shots.json")
        ? JSON.parse(readFileSync(join(OUT, dev, "shots.json"), "utf8"))
        : [];
    } catch {
      list = [];
    }
    if (!list.length) continue;
    nav += `<a href="#${dev}">${esc(title)}</a>`;
    body += `<h2 id="${dev}">${esc(title)}</h2><div class="grid ${dev}">`;
    for (const s of list) {
      body += `<figure><a href="${dev}/${s.file}"><img loading="lazy" src="${dev}/${s.file}" alt="${esc(s.label)}"></a><figcaption><b>${esc(s.file.slice(0, 2))} ${esc(s.label)}</b>${s.note ? `<br>${esc(s.note)}` : ""}</figcaption></figure>`;
    }
    body += "</div>";
  }
  const html = `<!doctype html>
<html lang="ja"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>画面キャプチャ集 | Dopa Pinball</title>
<style>
body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#111827;color:#e5e7eb}
a{color:#93c5fd}h1{font-size:20px}h2{font-size:16px;margin-top:28px;border-bottom:1px solid #374151;padding-bottom:6px}
p{font-size:13px;color:#9ca3af;line-height:1.6}
nav a{display:inline-block;margin-right:14px;font-size:14px}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(160px,1fr))}
.grid.pc{grid-template-columns:repeat(auto-fill,minmax(300px,1fr))}
figure{margin:0;background:#1f2937;border-radius:8px;overflow:hidden}
img{width:100%;display:block}
figcaption{font-size:12px;padding:8px;line-height:1.5;color:#d1d5db}
</style></head><body>
<h1>画面キャプチャ集</h1>
<p>いろいろな状態の画面を自動で撮ったもの（CR-012）。見た目を直すときの「今の姿」の資料です。画像をタップすると原寸で開きます。<br>
撮り直し: <code>pnpm captures</code>（<code>tests/captures/captures.spec.ts</code>）→ <code>python3 docs/build-html.py</code>。<a href="../../index.html">設計書トップへ</a></p>
<nav>${nav}</nav>
${body}
</body></html>
`;
  writeFileSync(join(OUT, "index.html"), html);
}
