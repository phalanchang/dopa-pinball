// TST-002 review1 以降の追加機能（CR-001〜007）
import type { Page } from "@playwright/test";
import { expect, test } from "./evidence-fixture";
import { pickChar, start } from "./helpers";

/** ラウンドをクリア扱いにして、所持金を持たせてショップを開く */
async function openShop(page: Page, money: number): Promise<void> {
  await page.evaluate((m) => {
    window.__pinball.debugForceEnd(true);
    window.__pinball.run.money = m;
  }, money);
  await page.click("#btn-shop");
  await expect(page.locator(".tabs")).toBeVisible();
}

/** 配置エディタの論理座標 → 画面座標 */
async function editorPoint(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const box = await page.locator("#editor").boundingBox();
  if (!box) throw new Error("editor が無い");
  const s = box.width / 480;
  return { x: box.x + x * s, y: box.y + y * s };
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 });
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
}

test("REQ-013: キャラを選ぶと見た目が変わり、スキルを発動できる", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page, "kuro");
  await expect(page.locator("#char-card")).toContainText("クロ");
  await expect(page.locator("#btn-skill")).not.toHaveClass(/ready/);
  await page.keyboard.press("KeyS");
  expect(await page.evaluate(() => window.__pinball.world.balls.length)).toBe(1);
  await page.evaluate(() => {
    window.__pinball.skillCharge = 1;
  });
  await expect(page.locator("#btn-skill")).toHaveClass(/ready/);
  await evidence.capture("スキルゲージ満タン");
  await page.keyboard.press("KeyS");
  expect(await page.evaluate(() => window.__pinball.world.balls.length)).toBe(9);
  await page.waitForTimeout(400);
  await evidence.capture("クロのスキル「ねこだまし」でボールが降る");
  expect(errors).toEqual([]);
});

test("REQ-009: ショップの配置タブでドラッグ＆ドロップして付け替え・取り外しできる", async ({
  page,
  evidence,
}) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page);
  await openShop(page, 0);
  await page.click("[data-tab='place']");
  await expect(page.locator("#editor")).toBeVisible();
  await evidence.capture("配置エディタ");

  const { id, slot, from, free } = await page.evaluate(() => {
    const g = window.__pinball;
    const o = g.run.objects[0];
    const used = new Set(g.run.objects.map((x) => x.slot));
    const freeIdx = window.__slots.findIndex((_, i) => !used.has(i));
    const p = window.__slots[o.slot];
    const q = window.__slots[freeIdx];
    return {
      id: o.id,
      slot: o.slot,
      from: { x: p.x, y: p.y - 70 },
      free: { idx: freeIdx, x: q.x, y: q.y - 70 },
    };
  });
  // 空きスロットへ移動
  await drag(page, await editorPoint(page, from.x, from.y), await editorPoint(page, free.x, free.y));
  expect(await page.evaluate((i) => window.__pinball.run.objects.find((o) => o.id === i)?.slot, id)).toBe(
    free.idx,
  );
  // 倉庫へ外す
  await drag(page, await editorPoint(page, free.x, free.y), await editorPoint(page, 240, 530));
  expect(await page.evaluate((i) => window.__pinball.run.objects.find((o) => o.id === i)?.slot, id)).toBe(-1);
  await evidence.capture("1 個を倉庫へ外した");
  // 倉庫から元のスロットへ戻す
  const trayItem = await editorPoint(page, 16 + 25, 476 + 30 + 25);
  await drag(page, trayItem, await editorPoint(page, from.x, from.y));
  expect(await page.evaluate((i) => window.__pinball.run.objects.find((o) => o.id === i)?.slot, id)).toBe(
    slot,
  );
  // 次ラウンドの当たり判定に反映される
  await page.click("#btn-next");
  const colliderIds = await page.evaluate(() => window.__pinball.world.colliders.map((c) => c.objId));
  expect(colliderIds).toContain(id);
  expect(errors).toEqual([]);
});

test("REQ-011/012: 施設の建設とオートフリッパーの解放", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page);
  await openShop(page, 200);
  await page.click("[data-tab='facility']");
  await evidence.capture("施設・機能タブ");
  for (const k of ["lift", "fan", "kicker"]) await page.click(`[data-fac='${k}']`);
  await page.click("#btn-autobuy");
  const r = await page.evaluate(() => ({
    ...window.__pinball.run.facilities,
    auto: window.__pinball.run.autoFlipperOwned,
  }));
  expect(r).toEqual({ lift: 1, fan: 1, kicker: 1, auto: true });
  await evidence.capture("施設を建設・オート解放");
  await page.click("#btn-next");
  await expect(page.locator("#auto-state")).toHaveText("ON");
  await page.keyboard.press("KeyF");
  await expect(page.locator("#auto-state")).toHaveText("OFF");
  await page.keyboard.press("KeyF");
  await evidence.capture("ラウンド2（施設あり・AUTO ON）");
  expect(errors).toEqual([]);
});

test("REQ-010: 高レベルは数字で表示され、強化費が高い", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page);
  await page.evaluate(() => {
    const objs = window.__pinball.run.objects;
    objs[0].level = 12;
    objs[1].level = 29;
    objs[2].level = 30;
  });
  await openShop(page, 10);
  await expect(page.locator(".owned-row", { hasText: "Lv30" }).locator("button")).toHaveText("MAX");
  await evidence.capture("Lv30 は MAX・Lv29 は高額");
  await page.click("#btn-next");
  await page.waitForTimeout(200);
  await evidence.capture("盤面で Lv が数字表示");
  expect(errors).toEqual([]);
});

test("REQ-014: ラウンド 10 以降は制限時間。時間切れで TIME UP、ベスト記録が残る", async ({
  page,
  evidence,
}) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page);
  await expect(page.locator("#timer")).toHaveClass(/hidden/);
  await page.evaluate(() => window.__pinball.debugJumpRound(10));
  await expect(page.locator("#timer")).not.toHaveClass(/hidden/);
  await expect(page.locator("#timer-val")).toHaveText(/^(60|59)$/);
  await page.evaluate(() => {
    window.__pinball.timeLeft = 8;
  });
  await expect(page.locator("#timer")).toHaveClass(/warn/);
  await evidence.capture("残り 10 秒以下で警告");
  await page.evaluate(() => {
    window.__pinball.timeLeft = 0.05;
  });
  await expect(page.locator(".card h2")).toHaveText("TIME UP");
  await expect(page.locator(".card")).toContainText("到達ラウンド 10");
  await evidence.capture("TIME UP");
  await page.click("#btn-retry");
  await expect(page.locator(".card")).toContainText("ベスト記録: ラウンド 10");
  await evidence.capture("キャラ選択にベスト記録");
  expect(errors).toEqual([]);
});

test("REQ-008: ボールが大量でも遊べる（200 個）", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page, "kuro");
  await page.evaluate(() => {
    // 得点で即クリアして画面が隠れないよう、目標到達済み扱いにする
    window.__pinball.targetReached = true;
    const w = window.__pinball.world;
    for (let i = 0; i < 200; i++) w.spawnAt(40 + (i % 18) * 21, 100 + Math.floor(i / 18) * 24, 0, 0);
  });
  const fps = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let n = 0;
        const t0 = performance.now();
        const tick = () => {
          n++;
          if (performance.now() - t0 < 2000) requestAnimationFrame(tick);
          else resolve(n / 2);
        };
        requestAnimationFrame(tick);
      }),
  );
  await evidence.capture(`200 個のボール（${Math.round(fps)} fps）`);
  test.info().annotations.push({ type: "fps", description: String(fps) });
  expect(fps).toBeGreaterThan(20);
  expect(errors).toEqual([]);
});
