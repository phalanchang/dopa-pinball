// Palcade 用ビルド: ゲームを play/ に作り、最上部の index.html（Palcade が開くページ）を作る。
// 元のページは app.html（開発サーバーは / でこれを返す）。index.html は生成物なので手で直さない。
import { execSync } from "node:child_process";
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";

execSync("node_modules/.bin/vite build --outDir play --emptyOutDir", {
  stdio: "inherit",
  env: { ...process.env, PALCADE_BUILD: "1" },
});
// play/app.html の ./assets/ は play/ の中を指すので、最上部へ置くぶん ./play/assets/ に直す
const html = readFileSync("play/app.html", "utf8").replaceAll('"./assets/', '"./play/assets/');
writeFileSync("index.html", html);
rmSync("play/app.html");
console.log("index.html と play/ を作りました");

// クラシック版（classic/ の凍結ビルド。/classic/ 前提の絶対パス）を play/classic/ に相対パスで置く。
// ゲームのコードは触らず、index.html だけを直す: 相対パス・Palcade SDK・橋渡し（scripts/classic-shim.js）
cpSync("classic", "play/classic", { recursive: true });
cpSync("scripts/classic-shim.js", "play/classic/palcade-shim.js");
const entry = readdirSync("play/classic/assets").find((f) => /^index-.*\.js$/.test(f));
let classic = readFileSync("play/classic/index.html", "utf8");
classic = classic
  .replace(
    /<script type="module" crossorigin src="\/classic\/assets\/[^"]+"><\/script>/,
    `<script src="https://cdn.palcade.ai/sdk/v2.5/palcade.js"></script>\n    <script>window.__CLASSIC_ENTRY__ = "./assets/${entry}";</script>\n    <script type="module" src="./palcade-shim.js"></script>`,
  )
  .replaceAll('"/classic/assets/', '"./assets/')
  .replace('href="../" class="classic-back"', 'href="../../index.html" class="classic-back"');
writeFileSync("play/classic/index.html", classic);
console.log("play/classic/ を作りました");
