// CR-020 / SCR-001: 盤面 canvas は #board の大きさに追従する（iPhone で小さいまま残る不具合）
import { expect, test } from "./evidence-fixture";
import { pickChar, start } from "./helpers";

test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

/** canvas が #board の縦か横いっぱい（1px 以内）に描かれているか */
async function fill(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const b = (document.getElementById("board") as HTMLElement).getBoundingClientRect();
    const c = (document.getElementById("game") as HTMLElement).getBoundingClientRect();
    return { bw: b.width, bh: b.height, cw: c.width, ch: c.height };
  });
}

test("CR-020: スマホ縦で盤面が #board の余白いっぱいに描かれる", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page, "kuro");
  const f = await fill(page);
  expect(Math.max(f.bw - f.cw, f.bh - f.ch)).toBeGreaterThanOrEqual(0);
  expect(Math.min(f.bw - f.cw, f.bh - f.ch)).toBeLessThanOrEqual(1);
  await evidence.capture("スマホ縦の盤面");
  expect(errors).toEqual([]);
});

test("CR-020: window のリサイズ無しで #board が変わっても盤面が追従する", async ({ page }) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page, "kuro");
  const before = await fill(page);
  // CSS 適用前に測った状況を再現: #board を一時的に低くして戻す（window の大きさは変えない）
  await page.evaluate(() => {
    (document.getElementById("board") as HTMLElement).style.flex = "0 0 150px";
  });
  await expect.poll(async () => (await fill(page)).ch).toBeLessThanOrEqual(151);
  await page.evaluate(() => {
    (document.getElementById("board") as HTMLElement).style.flex = "";
  });
  await expect.poll(async () => (await fill(page)).ch).toBeCloseTo(before.ch, 0);
  expect(errors).toEqual([]);
});

test("CR-033: スマホ幅で HUD が 1 行に収まる（言語切替は短い 1 ボタン）", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page, "kuro");
  const hudH = await page.evaluate(
    () => (document.getElementById("hud") as HTMLElement).getBoundingClientRect().height,
  );
  expect(hudH).toBeLessThanOrEqual(60);
  await expect(page.locator("#lang .lang-short")).toBeVisible();
  await expect(page.locator("#lang .lang-opt").first()).toBeHidden();
  await evidence.capture("スマホ幅の HUD");
  expect(errors).toEqual([]);
});
