// E2E 共通ヘルパー
import { type Page, expect } from "@playwright/test";
import type { Game } from "../../src/game/game";

declare global {
  interface Window {
    __pinball: Game;
    __slots: { x: number; y: number }[];
  }
}

/** タイトル → キャラ選択 → 開始 */
export async function pickChar(page: Page, id = "mike"): Promise<void> {
  await page.click("#btn-start");
  await expect(page.locator(".char-opt")).toHaveCount(4);
  await page.click(`[data-char='${id}']`);
  await expect(page.locator("#overlay")).not.toHaveClass(/show/);
}

export async function start(page: Page, errors: string[]): Promise<void> {
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("/?debug");
  await expect(page.locator("#btn-start")).toBeVisible();
}
