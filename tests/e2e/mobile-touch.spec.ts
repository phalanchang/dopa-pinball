// CR-019 / REQ-025: スマホ（タッチ端末）での拡大抑止とスキル操作の案内
import { expect, test } from "./evidence-fixture";
import { pickChar, start } from "./helpers";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("REQ-025: タッチ端末ではページが拡大されない設定になっている", async ({ page }) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page, "kuro");
  const ta = await page.evaluate(() => ({
    skill: getComputedStyle(document.getElementById("btn-skill") as HTMLElement).touchAction,
    hud: getComputedStyle(document.getElementById("hud") as HTMLElement).touchAction,
    game: getComputedStyle(document.getElementById("game") as HTMLElement).touchAction,
  }));
  expect(ta.skill).toBe("manipulation");
  expect(ta.hud).toBe("manipulation");
  expect(ta.game).toBe("none");
  // 盤面を素早く 2 回タップしても拡大されない（フリッパーは動く）
  const box = await page.locator("#game").boundingBox();
  if (!box) throw new Error("盤面が無い");
  await page.evaluate(() => {
    window.__pinball.world.balls[0].y = 300; // 発射待ちを外してフリッパー操作にする
  });
  await page.touchscreen.tap(box.x + 40, box.y + box.height - 60);
  await page.touchscreen.tap(box.x + 40, box.y + box.height - 60);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
  expect(errors).toEqual([]);
});

test("REQ-025: スキルボタンにたまり具合とタップの案内が出て、初回は吹き出しが出る", async ({
  page,
  evidence,
}) => {
  const errors: string[] = [];
  await start(page, errors);
  await page.evaluate(() => localStorage.removeItem("dopa-pinball-skill-tip"));
  await page.reload();
  await pickChar(page, "kuro");
  await expect(page.locator("#bubble")).toContainText("左右タップでフリッパー");
  await expect(page.locator("#btn-skill small.key-only")).toBeHidden();
  await page.evaluate(() => {
    window.__pinball.skillCharge = 0.45;
  });
  await expect(page.locator("#skill-name")).toHaveText("⚡ねこだまし 45%");
  await expect(page.locator("#skill-tip")).toBeHidden();
  await page.evaluate(() => {
    window.__pinball.skillCharge = 0.999;
  });
  await expect(page.locator("#skill-name")).toHaveText("⚡ねこだまし タップ！");
  await expect(page.locator("#skill-tip")).toBeVisible();
  await expect(page.locator("#skill-tip")).toContainText("ここをタップでスキル発動");
  await expect(page.locator("#bubble")).toContainText("上のボタンをタップ");
  await evidence.capture("スマホ: 初回の満タンで吹き出し");
  await page.locator("#btn-skill").tap();
  expect(await page.evaluate(() => window.__pinball.world.balls.length)).toBeGreaterThan(1);
  await expect(page.locator("#skill-tip")).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("dopa-pinball-skill-tip"))).toBe("true");
  // 一度使えば以後は吹き出しが出ない
  await page.reload();
  await pickChar(page, "kuro");
  await page.evaluate(() => {
    window.__pinball.skillCharge = 1;
  });
  await expect(page.locator("#btn-skill")).toHaveClass(/ready/);
  await expect(page.locator("#skill-tip")).toBeHidden();
  expect(errors).toEqual([]);
});

test("REQ-025 / CR-023: 盤面の左右の余白（canvas の外）を押してもフリッパーが動き、連打しても拡大されない", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 664 }); // Safari のアドレスバー・ツールバー込みの iPhone の高さ
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page, "kuro");
  await page.evaluate(() => {
    window.__pinball.world.spawnAt(240, 300, 0, 0); // ボールを 2 個にして発射待ちを外し、フリッパー操作にする
  });
  await page.waitForTimeout(300);
  const board = await page.locator("#board").boundingBox();
  const game = await page.locator("#game").boundingBox();
  if (!board || !game) throw new Error("盤面が無い");
  expect(game.x - board.x).toBeGreaterThan(10); // 縦長画面では canvas の左右に余白がある
  const cdp = await page.context().newCDPSession(page);
  const touch = async (type: "touchStart" | "touchEnd", x: number, y: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const manual = () =>
    page.evaluate(() => ({
      ...(window.__pinball as unknown as { manual: { L: boolean; R: boolean } }).manual,
    }));
  const y = game.y + game.height - 40;
  // 左の余白
  await touch("touchStart", board.x + 4, y);
  expect((await manual()).L).toBe(true);
  await touch("touchEnd", board.x + 4, y);
  expect((await manual()).L).toBe(false);
  // 右の余白
  await touch("touchStart", board.x + board.width - 4, y);
  expect((await manual()).R).toBe(true);
  await touch("touchEnd", board.x + board.width - 4, y);
  // 余白を素早く連打
  for (let i = 0; i < 4; i++) {
    await touch("touchStart", board.x + 4, y);
    await touch("touchEnd", board.x + 4, y);
  }
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
  expect(errors).toEqual([]);
});

test("CR-034: 盤面より下を押してもフリッパーが動き、プレイ中は盤面の外へのタッチも拡大に使われない", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 664 });
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page, "kuro");
  await page.evaluate(() => {
    window.__pinball.world.spawnAt(240, 300, 0, 0); // 発射待ちを外し、フリッパー操作にする
  });
  await page.waitForTimeout(300);
  const board = await page.locator("#board").boundingBox();
  if (!board) throw new Error("盤面が無い");
  const cdp = await page.context().newCDPSession(page);
  const touch = async (type: "touchStart" | "touchEnd", x: number, y: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const manual = () =>
    page.evaluate(() => ({
      ...(window.__pinball as unknown as { manual: { L: boolean; R: boolean } }).manual,
    }));
  // 盤面の下の余白（#app の下の padding）
  const below = board.y + board.height + 2;
  await touch("touchStart", board.x + 20, below);
  expect((await manual()).L).toBe(true);
  await touch("touchEnd", board.x + 20, below);
  expect((await manual()).L).toBe(false);
  await touch("touchStart", board.x + board.width - 20, below);
  expect((await manual()).R).toBe(true);
  await touch("touchEnd", board.x + board.width - 20, below);
  // HUD（ボタンでない所）への touchstart はプレイ中は止める。ボタンへのタッチは止めない
  const blocked = await page.evaluate(() => {
    const fire = (el: Element) => {
      const t = new Touch({ identifier: 1, target: el, clientX: 1, clientY: 1 });
      const ev = new TouchEvent("touchstart", {
        touches: [t],
        targetTouches: [t],
        bubbles: true,
        cancelable: true,
      });
      el.dispatchEvent(ev);
      return ev.defaultPrevented;
    };
    return {
      hud: fire(document.getElementById("hud-score") as Element),
      skill: fire(document.getElementById("btn-skill") as Element),
    };
  });
  expect(blocked).toEqual({ hud: true, skill: false });
  expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
  expect(errors).toEqual([]);
});
