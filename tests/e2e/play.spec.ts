// TST-001 プレイの一巡（タイトル → キャラ選択 → プレイ → クリア → ショップ → 次ラウンド / ゲームオーバー）
import { expect, test } from "./evidence-fixture";
import { levelOf, objectPoint, pickChar, start } from "./helpers";

test("REQ-001/002/005: 発射してボールがオブジェクトに当たり得点が入る", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await evidence.capture("タイトル画面");
  await page.click("#btn-start");
  await expect(page.locator(".char-opt")).toHaveCount(4);
  await evidence.capture("キャラクター選択");
  await page.click("[data-char='mike']");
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
  await pickChar(page);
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

  // CR-008: 盤面のオブジェクトをタップして強化
  const id = await page.evaluate(() => window.__pinball.run.objects[0].id);
  const pt = await objectPoint(page, id);
  await page.mouse.click(pt.x, pt.y);
  expect(await levelOf(page, id)).toBe(2);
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
  await pickChar(page);
  await page.evaluate(() => window.__pinball.debugForceEnd(false));
  await expect(page.locator(".card h2")).toContainText("GAME OVER");
  await evidence.capture("ゲームオーバー");
  await page.click("#btn-retry");
  await expect(page.locator(".char-opt")).toHaveCount(4);
  await page.click("[data-char='mike']");
  await expect(page.locator("#hud-round")).toHaveText("1");
  await expect(page.locator("#hud-balls")).toHaveText("3");
  expect(errors).toEqual([]);
});

test("REQ-001: スマホ幅でもレイアウトが崩れない", async ({ page, evidence }) => {
  const errors: string[] = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page, errors);
  await pickChar(page);
  await page.waitForTimeout(300);
  const box = await page.locator("#game").boundingBox();
  expect(box?.width).toBeGreaterThan(250);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
  await evidence.capture("スマホ幅のゲーム画面");
  expect(errors).toEqual([]);
});

test("REQ-024: ゲームオーバーで記録 → ランキングに載る（CR-018）", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await page.click("#btn-ranking");
  await expect(page.locator(".card h2")).toContainText("この端末の記録");
  await expect(page.locator(".card")).toContainText("まだ記録がありません");
  await page.click("#btn-lb-back");
  await pickChar(page);
  await page.evaluate(() => {
    const g = window.__pinball;
    const coin = g.run.objects.find((o) => o.kind === "coin");
    if (coin) g.activate(coin.id, g.world.spawnAt(100, 100, 0, 0), 0);
    g.debugForceEnd(false);
  });
  await expect(page.locator(".card h2")).toContainText("GAME OVER");
  await expect(page.locator(".run-stats")).toContainText("分身ポイント");
  await expect(page.locator(".rank-ins")).toContainText("1 位");
  await evidence.capture("ゲームオーバーの統計");
  await page.click("#btn-ranking");
  await expect(page.locator("table.lb tr.me")).toHaveCount(1);
  await page.click("[data-lb='cloneScore']");
  await expect(page.locator("table.lb tr")).toHaveCount(1);
  await evidence.capture("ランキング（分身）");
  await page.click("[data-lb='totals']");
  await expect(page.locator("table.lb")).toContainText("1 回");
  await page.click("#btn-lb-back");
  await expect(page.locator("#btn-retry")).toBeVisible();
  expect(errors).toEqual([]);
});

test("CR-026: ゲームオーバーにオブジェクト別の獲得ポイント・発動回数が出る", async ({ page, evidence }) => {
  const errors: string[] = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page, errors);
  await pickChar(page);
  await page.evaluate(() => {
    const g = window.__pinball;
    const bumper = g.run.objects.find((o) => o.kind === "bumper");
    const coin = g.run.objects.find((o) => o.kind === "coin");
    if (bumper) g.activate(bumper.id, null, 0);
    if (coin) g.activate(coin.id, null, 0);
    g.debugForceEnd(false);
  });
  await expect(page.locator(".card h2")).toContainText("GAME OVER");
  const rows = page.locator(".obj-stats .os-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toHaveAttribute("data-kind", "bumper");
  await expect(rows.first()).toContainText("👑");
  await expect(rows.first()).toContainText("×1回");
  await expect(page.locator(".os-row[data-kind='coin'] .os-money")).toBeVisible();
  // 1 位の割合バーは 100%
  await expect(rows.first()).toHaveAttribute("style", /--os-w:100%/);
  await evidence.capture("ゲームオーバーのオブジェクト別成績（スマホ）");
  expect(errors).toEqual([]);
});

test("CR-017 タイトルからクラシック（今までの版）を選べる", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#btn-start")).toBeVisible();
  const link = page.locator("#btn-classic");
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "./classic/");
  await expect(link).toContainText("クラシック版で遊ぶ");
});

test("CR-032: Palcade の外でも起動し、言語の切り替えをブラウザに覚える", async ({ page }) => {
  const errors: string[] = [];
  await start(page, errors);
  expect(await page.evaluate(() => (window as unknown as { __palcadeHost: boolean }).__palcadeHost)).toBe(
    false,
  );
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  await page.click("#lang");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  expect(await page.evaluate(() => localStorage.getItem("dopa-pinball-locale"))).toBe("en");
  await page.reload();
  await expect(page.locator("#btn-start")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await pickChar(page);
  await expect(page.locator("#hud-balls")).toBeVisible();
  expect(errors).toEqual([]);
});
