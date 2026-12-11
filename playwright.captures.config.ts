// 画面キャプチャ集の撮影（`pnpm captures`）。通常の E2E とは別設定（tests/captures のみ）
// 出力: docs/assets/captures/<端末>/NN-<名前>.png ＋ index.html（設計書の /docs/assets/captures/ で見られる）
import { defineConfig } from "@playwright/test";

const PORT = Number.parseInt(process.env.E2E_PORT ?? "5199", 10);

export default defineConfig({
  testDir: "./tests/captures",
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  timeout: 180_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    // ローカルに Chrome があればそれを使う（CAPTURE_CHANNEL=chrome）
    channel: process.env.CAPTURE_CHANNEL || undefined,
  },
  projects: [
    // iPhone 相当（CSS 390×844 を 2 倍で描く）
    { name: "phone", use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } },
    { name: "pc", use: { viewport: { width: 1280, height: 720 } } },
  ],
  webServer: {
    command: `pnpm exec vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
  },
});
