// ツイート用プロモ動画の収録（`pnpm promo`）。
// 画面は CDP の screencast で 1 コマずつ JPEG で取り込み、音はゲームの出力をブラウザ内で録音して、
// 両方の時刻（epoch 秒）で合わせて ffmpeg で MP4（H.264 / AAC）にする。出力: IT/promo/<TS>/
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { type Page, expect, test } from "@playwright/test";
import type { Sound } from "../../src/audio/audio";
import type { ObjectKind } from "../../src/game/catalog";
import type { Game } from "../../src/game/game";

declare global {
  interface Window {
    __pinball: Game;
    __slots: { x: number; y: number }[];
    __sound: Sound;
    __rec?: { recorder: MediaRecorder; chunks: Blob[]; start: number };
  }
}

/** 中央から外側へ並んだスロット順に置く、見栄えのする盤面 */
const LAYOUT: [ObjectKind, number][] = [
  ["bumper", 12],
  ["mult", 8],
  ["bumper", 12],
  ["split", 10],
  ["mult", 8],
  ["zap", 6],
  ["bumper", 12],
  ["lucky", 8],
  ["coin", 6],
  ["bomb", 5],
  ["mult", 8],
  ["bumper", 10],
  ["split", 10],
  ["peg", 10],
  ["coin", 6],
  ["split", 10],
  ["mult", 6],
  ["peg", 10],
  ["split", 10],
  ["bumper", 10],
  ["peg", 8],
  ["bomb", 4],
  ["coin", 5],
  ["peg", 8],
  ["mult", 6],
  ["peg", 6],
  ["peg", 6],
];

async function objectPoint(page: Page, index: number): Promise<{ x: number; y: number }> {
  const p = await page.evaluate((i) => {
    const o = window.__pinball.run.objects[i];
    const s = window.__slots[o.slot];
    return { x: s.x, y: s.y - 70 };
  }, index);
  const box = await page.locator("#editor").boundingBox();
  if (!box) throw new Error("editor が無い");
  const k = box.width / 480;
  return { x: box.x + p.x * k, y: box.y + p.y * k };
}

test("promo video", async ({ page }) => {
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = resolve("IT/promo", ts);
  const framesDir = join(dir, "frames");
  mkdirSync(framesDir, { recursive: true });

  await page.goto("/?debug");
  await expect(page.locator("#btn-start")).toBeVisible();
  await page.waitForTimeout(500);

  // ---- 画面の取り込み開始 ----
  const cdp = await page.context().newCDPSession(page);
  const frames: { file: string; t: number }[] = [];
  let capturing = true;
  cdp.on("Page.screencastFrame", async (f) => {
    if (capturing) {
      const file = join(framesDir, `${String(frames.length).padStart(5, "0")}.jpg`);
      writeFileSync(file, Buffer.from(f.data, "base64"));
      frames.push({ file, t: f.metadata.timestamp ?? Date.now() / 1000 });
    }
    await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1080, maxHeight: 1920 });

  // ---- 1. タイトル ----
  await page.waitForTimeout(1600);
  await page.click("#btn-start");
  // 音の録音開始（START で AudioContext ができた直後）
  await page.evaluate(() => {
    const stream = window.__sound.captureStream();
    if (!stream) throw new Error("音が取れない");
    const recorder = new MediaRecorder(stream, { mimeType: "audio/webm;codecs=opus" });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.start(250);
    window.__rec = { recorder, chunks, start: Date.now() / 1000 };
  });

  // ---- 2. キャラ選択 ----
  await expect(page.locator(".char-opt")).toHaveCount(4);
  await page.waitForTimeout(1500);
  await page.click("[data-char='kuro']");

  // 見栄えのする盤面にする（終盤のビルドを再現）
  await page.evaluate((layout) => {
    const g = window.__pinball;
    const run = g.run;
    run.round = 6;
    run.objects = layout
      .slice(0, window.__slots.length)
      .map(([kind, level], i) => ({ id: run.nextId++, kind, level, slot: i, spent: 0 }));
    run.facilities = { lift: 2, fan: 2, kicker: 3, ballcap: 0 };
    run.autoFlipperOwned = true;
    g.autoOn = true;
    g.syncColliders();
    g.targetReached = true; // 撮影中に目標到達で終わらせない
  }, LAYOUT);
  await page.waitForTimeout(700);

  // ---- 3. 発射（チャージが溜まる様子） ----
  await page.keyboard.down("Space");
  await page.waitForTimeout(1000);
  await page.keyboard.up("Space");
  await page.waitForTimeout(5500);

  // ---- 4. スキル「ねこだまし」→ 分裂で大量ボール・倍率で虹色に ----
  await page.evaluate(() => {
    window.__pinball.skillCharge = 1;
  });
  await page.waitForTimeout(700);
  await page.keyboard.press("KeyS");
  await page.waitForTimeout(4500);
  // もう一度スキル → ボールがあふれる
  await page.evaluate(() => {
    window.__pinball.skillCharge = 1;
  });
  await page.waitForTimeout(400);
  await page.keyboard.press("KeyS");
  await page.waitForTimeout(6000);

  // ---- 5. クリア → ショップでタップ強化 ----
  await page.evaluate(() => {
    window.__pinball.targetReached = false;
    window.__pinball.debugForceEnd(true);
    window.__pinball.run.money = 8000;
  });
  await page.waitForTimeout(1800);
  await page.click("#btn-shop");
  await expect(page.locator("#editor")).toBeVisible();
  await page.waitForTimeout(700);
  for (const i of [0, 2, 1, 6]) {
    const p = await objectPoint(page, i);
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(280);
  }
  const hold = await objectPoint(page, 4);
  await page.mouse.move(hold.x, hold.y);
  await page.mouse.down();
  await page.waitForTimeout(1300);
  await page.mouse.up();
  await page.waitForTimeout(300);
  await page.click("#btn-auto-up");
  await page.waitForTimeout(2200);

  // ---- 6. エンドカード ----
  await page.evaluate(() => {
    const css = `
      #promo-end{position:fixed;inset:0;z-index:99;display:flex;flex-direction:column;align-items:center;justify-content:center;
        gap:14px;text-align:center;background:radial-gradient(ellipse at center,rgba(46,16,101,.92),rgba(8,4,24,.97));
        color:#f1f5f9;font-family:system-ui,"Noto Sans JP",sans-serif;animation:pe .5s ease-out}
      #promo-end h1{margin:0;font-size:64px;line-height:1;font-weight:900;
        background:linear-gradient(90deg,#f0abfc,#fde047,#67e8f9);-webkit-background-clip:text;background-clip:text;color:transparent;
        filter:drop-shadow(0 0 18px rgba(240,171,252,.6))}
      #promo-end .c{font-size:30px;font-weight:900}
      #promo-end .s{font-size:17px;color:#c4b5fd}
      #promo-end .u{margin-top:18px;font-size:20px;font-weight:900;color:#1e1b4b;background:#fde047;padding:10px 18px;border-radius:14px}
      #promo-end .p{font-size:15px;color:#a5b4fc}
      @keyframes pe{from{opacity:0;transform:scale(1.15)}to{opacity:1;transform:scale(1)}}`;
    const st = document.createElement("style");
    st.textContent = css;
    document.head.appendChild(st);
    const el = document.createElement("div");
    el.id = "promo-end";
    el.innerHTML = `<div class="s">ドーパミン系ローグライト・ピンボール</div>
      <h1>DOPA<br>PINBALL</h1>
      <div class="c">当てて、稼いで、育てる。</div>
      <div class="s">ボールは無限に増える。倍率は虹色に輝く。</div>
      <div class="p">▶ ブラウザですぐ遊べる（PC・スマホ）</div>
      <div class="u">pinball-game.phalanchang.workers.dev</div>`;
    document.body.appendChild(el);
  });
  await page.waitForTimeout(3500);

  // ---- 取り込み終了 ----
  capturing = false;
  await cdp.send("Page.stopScreencast");
  const audio = await page.evaluate(async () => {
    const rec = window.__rec;
    if (!rec) throw new Error("録音されていない");
    await new Promise<void>((done) => {
      rec.recorder.onstop = () => done();
      rec.recorder.stop();
    });
    const blob = new Blob(rec.chunks, { type: "audio/webm" });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { b64: btoa(bin), start: rec.start };
  });
  const audioFile = join(dir, "audio.webm");
  writeFileSync(audioFile, Buffer.from(audio.b64, "base64"));

  // ---- MP4 へ（各コマの表示時間はタイムスタンプの差） ----
  expect(frames.length).toBeGreaterThan(200);
  const t0 = frames[0].t;
  const list = frames
    .map((f, i) => {
      const next = frames[i + 1]?.t ?? f.t + 0.5;
      return `file '${f.file}'\nduration ${Math.max(0.001, next - f.t).toFixed(4)}`;
    })
    .join("\n");
  const listFile = join(dir, "frames.txt");
  writeFileSync(listFile, `${list}\nfile '${frames[frames.length - 1].file}'\n`);
  const total = frames[frames.length - 1].t + 0.5 - t0;
  const offset = Math.max(0, audio.start - t0);
  const encode = (w: number, h: number, name: string) =>
    execFileSync("ffmpeg", [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      listFile,
      "-itsoffset",
      offset.toFixed(3),
      "-i",
      audioFile,
      "-map",
      "0:v",
      "-map",
      "1:a",
      "-vf",
      `fps=30,scale=${w}:${h}:flags=lanczos,fade=t=in:st=0:d=0.4,format=yuv420p`,
      "-af",
      `apad,afade=t=out:st=${(total - 1.2).toFixed(2)}:d=1.2`,
      "-t",
      total.toFixed(2),
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      "18",
      "-profile:v",
      "high",
      "-c:a",
      "aac",
      "-b:a",
      "160k",
      "-ar",
      "48000",
      "-movflags",
      "+faststart",
      join(dir, name),
    ]);
  encode(1080, 1920, "dopa-pinball_1080x1920.mp4");
  encode(720, 1280, "dopa-pinball_720x1280.mp4");
  console.log(
    `PROMO dir=${dir} frames=${frames.length} seconds=${total.toFixed(1)} avgFps=${(frames.length / total).toFixed(1)} audioOffset=${offset.toFixed(2)}`,
  );
});
