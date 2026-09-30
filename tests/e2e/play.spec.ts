// TST-001 プレイの一巡（タイトル → プレイ → クリア → ショップ → 次ラウンド / ゲームオーバー）
import type { Page } from "@playwright/test";
import type { Game } from "../../src/game/game";
import { expect, test } from "./evidence-fixture";

declare global {
  interface Window {
    __pinball: Game;
  }
}

async function start(page: Page, errors: string[]): Promise<void> {
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("/?debug");
  await expect(page.locator("#btn-start")).toBeVisible();
}

test("REQ-001/002/005: 発射してボールがオブジェクトに当たり得点が入る", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await evidence.capture("タイトル画面");
  await page.click("#btn-start");
  await expect(page.locator("#overlay")).not.toHaveClass(/show/);
  await expect(page.locator("#hud-balls")).toHaveText("3");
  await evidence.capture("ラウンド1開始（プランジャーにボール待機）");

  await page.keyboard.down("Space");
  await page.waitForTimeout(900);
  await page.keyboard.up("Space");
  await expect(page.locator("#hud-balls")).toHaveText("2");
  await page.waitForTimeout(700);
  await evidence.capture("発射直後");

  // フリッパーを交互に動かしながら得点が入るのを待つ
  await expect
    .poll(
      async () => {
        await page.keyboard.down("ArrowLeft");
        await page.keyboard.down("ArrowRight");
        await page.waitForTimeout(120);
        await page.keyboard.up("ArrowLeft");
        await page.keyboard.up("ArrowRight");
        return page.evaluate(() => window.__pinball.run.score);
      },
      { timeout: 30_000, intervals: [300] },
    )
    .toBeGreaterThan(0);
  await evidence.capture("オブジェクトに当たり得点・エフェクト");
  expect(errors).toEqual([]);
});

test("REQ-003/004: クリア → ショップで購入・強化 → 次ラウンド", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await page.click("#btn-start");
  await page.evaluate(() => {
    window.__pinball.debugForceEnd(true);
    window.__pinball.run.money = 60;
  });
  await expect(page.locator("#btn-shop")).toBeVisible();
  await expect(page.locator(".card h2")).toContainText("CLEAR");
  await evidence.capture("ラウンドクリア結果");

  await page.click("#btn-shop");
  await expect(page.locator(".shop-grid .item")).toHaveCount(3);
  await evidence.capture("ショップ");

  const before = await page.evaluate(() => window.__pinball.run.objects.length);
  await page.locator("[data-buy='0']").click();
  await expect(page.locator(".shop-grid .item").first()).toHaveClass(/sold/);
  expect(await page.evaluate(() => window.__pinball.run.objects.length)).toBe(before + 1);

  const firstUp = page.locator("[data-up]").first();
  const id = Number(await firstUp.getAttribute("data-up"));
  await firstUp.click();
  expect(await page.evaluate((i) => window.__pinball.run.objects.find((o) => o.id === i)?.level, id)).toBe(2);
  await evidence.capture("購入・強化後");

  await page.click("#btn-next");
  await expect(page.locator("#hud-round")).toHaveText("2");
  await expect(page.locator("#overlay")).not.toHaveClass(/show/);
  await evidence.capture("ラウンド2（オブジェクト追加済み）");
  expect(errors).toEqual([]);
});

test("REQ-003: 目標未達でゲームオーバー → リトライ", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await page.click("#btn-start");
  await page.evaluate(() => window.__pinball.debugForceEnd(false));
  await expect(page.locator(".card h2")).toContainText("GAME OVER");
  await evidence.capture("ゲームオーバー");
  await page.click("#btn-retry");
  await expect(page.locator("#hud-round")).toHaveText("1");
  await expect(page.locator("#hud-balls")).toHaveText("3");
  expect(errors).toEqual([]);
});

test("REQ-001: スマホ幅でもレイアウトが崩れない", async ({ page, evidence }) => {
  const errors: string[] = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page, errors);
  await page.click("#btn-start");
  await page.waitForTimeout(300);
  const box = await page.locator("#game").boundingBox();
  expect(box?.width).toBeGreaterThan(250);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
  await evidence.capture("スマホ幅のゲーム画面");
  expect(errors).toEqual([]);
});
