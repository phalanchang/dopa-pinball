// プロモ動画の収録（`pnpm promo`）。通常の E2E とは別設定（tests/promo のみ・証跡なし）
import { defineConfig } from "@playwright/test";

const PORT = Number.parseInt(process.env.E2E_PORT ?? "5199", 10);

export default defineConfig({
  testDir: "./tests/promo",
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  timeout: 240_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    // スマホ縦画面（CSS 540×960）を 2 倍の解像度で描く → 1080×1920
    viewport: { width: 540, height: 960 },
    deviceScaleFactor: 2,
    launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
  },
  webServer: {
    command: `pnpm exec vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
  },
});
