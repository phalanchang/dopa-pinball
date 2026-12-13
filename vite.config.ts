import { cpSync, existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

/**
 * `public/assets/` にある女の子画像（heroine*.png）の一覧を `virtual:heroines` として渡す。
 * 画像の有無をブラウザから読みに行って確かめると、本番（Cloudflare）では無い画像が 404 になるため、
 * ビルド時に分かっている一覧だけを使う（画像を足したら dev サーバーを再起動 / ビルドし直す）
 */
function heroines() {
  const id = "virtual:heroines";
  return {
    name: "heroines",
    enforce: "pre" as const,
    resolveId: (src: string) => (src === id ? `\0${id}` : null),
    load(src: string) {
      if (src !== `\0${id}`) return null;
      let files: string[] = [];
      try {
        files = readdirSync(resolve(process.cwd(), "public/assets")).filter((f) => /^heroine.*\.png$/.test(f));
      } catch {
        files = [];
      }
      return `export default ${JSON.stringify(files)};`;
    },
  };
}

/**
 * 設計書（`docs/HTML/`）を `dist/docs/` に同梱する（CR-011）。
 * Cloudflare Pages のビルド（環境変数 `CF_PAGES=1`）か `PUBLISH_DOCS=1` のときだけ動く。
 * 本番の Workers（`pnpm run deploy`）のビルドには入れない＝本番の配信物は変わらない。
 */
function publishDocs() {
  let outDir = "dist";
  return {
    name: "publish-docs",
    apply: "build" as const,
    configResolved(config: { build: { outDir: string } }) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      if (!process.env.CF_PAGES && !process.env.PUBLISH_DOCS) return;
      const src = resolve(process.cwd(), "docs/HTML");
      if (!existsSync(src)) return;
      cpSync(src, resolve(process.cwd(), outDir, "docs"), { recursive: true });
    },
  };
}

/**
 * クラシック版の凍結ビルド（`classic/`）を `dist/classic/` に同梱する（CR-017 / FNC-018 / ADR-002）。
 * Pages でも本番 Workers でも常に同梱する（本番を公開してもクラシックが残るように）。
 * `classic/` は `scripts/build-classic.sh` で作り直す。手で直さない。
 */
function bundleClassic() {
  let outDir = "dist";
  return {
    name: "bundle-classic",
    apply: "build" as const,
    configResolved(config: { build: { outDir: string } }) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const src = resolve(process.cwd(), "classic");
      if (!existsSync(src)) return;
      cpSync(src, resolve(process.cwd(), outDir, "classic"), { recursive: true });
    },
  };
}

/**
 * Palcade 用: 最上部の index.html は `pnpm build:palcade` が作る配信用ページなので、
 * 開発サーバー（dev・E2E）は元のページ app.html を `/` で返す
 */
function devEntry() {
  return {
    name: "dev-entry",
    apply: "serve" as const,
    configureServer(server: { middlewares: { use: (fn: (req: { url?: string }, res: unknown, next: () => void) => void) => void } }) {
      server.middlewares.use((req, _res, next) => {
        const u = req.url ?? "/";
        if (u === "/" || u.startsWith("/?") || u.startsWith("/index.html")) {
          req.url = `/app.html${u.includes("?") ? u.slice(u.indexOf("?")) : ""}`;
        }
        next();
      });
    },
  };
}

/**
 * CR-032: 通常のビルド（Cloudflare Pages・本番 Workers）は `/` で開けるよう、`dist/app.html` を `dist/index.html` にもコピーする。
 * Palcade 用ビルド（PALCADE_BUILD=1）は scripts/build-palcade.mjs が最上部の index.html を作るので使わない
 */
function standaloneIndex() {
  let outDir = "dist";
  return {
    name: "standalone-index",
    apply: "build" as const,
    configResolved(config: { build: { outDir: string } }) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const app = resolve(process.cwd(), outDir, "app.html");
      if (existsSync(app)) cpSync(app, resolve(process.cwd(), outDir, "index.html"));
    },
  };
}

// PALCADE_BUILD=1（scripts/build-palcade.mjs）: 配信ページ用のビルド。クラシック版の同梱はしない（Palcade では動かない）
const palcadeBuild = Boolean(process.env.PALCADE_BUILD);

export default defineConfig({
  base: "./",
  define: { __PALCADE_BUILD__: JSON.stringify(palcadeBuild) },
  plugins: [heroines(), devEntry(), publishDocs(), ...(palcadeBuild ? [] : [bundleClassic(), standaloneIndex()])],
  build: { target: "es2022", rollupOptions: { input: resolve(process.cwd(), "app.html") } },
  test: {
    include: [process.env.SIM ? "tests/sim/**/*.test.ts" : "tests/unit/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
  },
});
