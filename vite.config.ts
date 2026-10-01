import { readdirSync } from "node:fs";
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

export default defineConfig({
  base: "./",
  plugins: [heroines()],
  test: { include: [process.env.SIM ? "tests/sim/**/*.test.ts" : "tests/unit/**/*.test.ts"] },
});
