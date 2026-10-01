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

/** ショップ盤面エディタの論理座標 → 画面座標 */
export async function editorPoint(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const box = await page.locator("#editor").boundingBox();
  if (!box) throw new Error("editor が無い");
  const s = box.width / 480;
  return { x: box.x + x * s, y: box.y + y * s };
}

/** 盤上のオブジェクト（id）の画面座標 */
export async function objectPoint(page: Page, id: number): Promise<{ x: number; y: number }> {
  const p = await page.evaluate((i) => {
    const o = window.__pinball.run.objects.find((x) => x.id === i);
    if (!o || o.slot < 0) throw new Error("盤上にない");
    const s = window.__slots[o.slot];
    return { x: s.x, y: s.y - 70 };
  }, id);
  return editorPoint(page, p.x, p.y);
}

export async function levelOf(page: Page, id: number): Promise<number | undefined> {
  return page.evaluate((i) => window.__pinball.run.objects.find((o) => o.id === i)?.level, id);
}
