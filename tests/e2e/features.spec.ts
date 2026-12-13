// TST-002 review1 以降の追加機能（CR-001〜007）
import type { Page } from "@playwright/test";
import { expect, test } from "./evidence-fixture";
import { editorPoint, levelOf, objectPoint, pickChar, start } from "./helpers";

/** ラウンドをクリア扱いにして、所持金を持たせてショップを開く */
async function openShop(page: Page, money: number): Promise<void> {
  await page.evaluate((m) => {
    window.__pinball.debugForceEnd(true);
    window.__pinball.run.money = m;
  }, money);
  await page.click("#btn-shop");
  await expect(page.locator(".tabs")).toBeVisible();
  // CR-025: ショップの枠は縮んで弾む（pop）演出をしないので、開いてすぐ座標を測れる
  await expect(page.locator(".shop-card")).toHaveCSS("animation-name", "none");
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
  const trayItem = await editorPoint(page, 16 + 24, 476 + 26 + 24);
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
  expect(r).toEqual({ lift: 1, fan: 1, kicker: 1, ballcap: 0, auto: true });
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
  const [id12, id29, id30] = await page.evaluate(() =>
    window.__pinball.run.objects.slice(0, 3).map((o) => o.id),
  );
  // Lv30 はタップしても上がらず MAX と出る
  let pt = await objectPoint(page, id30);
  await page.mouse.click(pt.x, pt.y);
  expect(await levelOf(page, id30)).toBe(30);
  await expect(page.locator("#obj-info")).toContainText("MAX");
  // Lv29 は高額でお金が足りない
  pt = await objectPoint(page, id29);
  await page.mouse.click(pt.x, pt.y);
  expect(await levelOf(page, id29)).toBe(29);
  await expect(page.locator("#obj-info")).toContainText("強化 $");
  expect(await levelOf(page, id12)).toBe(12);
  await evidence.capture("Lv30 は MAX・Lv29 は高額でお金不足");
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
  await expect(page.locator(".card")).toContainText("ベスト記録（新バージョン）: ラウンド 10");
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
    // 半分のボールに ×1.5〜×20 の倍率を付ける（CR-009: 大量でも色で見分けられること）
    for (let i = 0; i < 200; i++) {
      w.spawnAt(40 + (i % 18) * 21, 100 + Math.floor(i / 18) * 24, 0, 0, i % 2 ? 1 : 1.5 + ((i * 7) % 19));
    }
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
  await evidence.capture(`200 個のボール・半分が倍率つき（${Math.round(fps)} fps）`);
  test.info().annotations.push({ type: "fps", description: String(fps) });
  expect(fps).toBeGreaterThan(20);
  expect(errors).toEqual([]);
});

test("REQ-015: ショップはスクロールなしで、タップ・長押し・おまかせで強化できる", async ({
  page,
  evidence,
}) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page);
  // 盤面を満杯（27 個）＋倉庫 9 個にする
  await page.evaluate(() => {
    const run = window.__pinball.run;
    const used = new Set(run.objects.map((o) => o.slot));
    for (let i = 0; i < window.__slots.length; i++) {
      if (!used.has(i)) run.objects.push({ id: run.nextId++, kind: "peg", level: 1, slot: i, spent: 0 });
    }
    for (let i = 0; i < 9; i++)
      run.objects.push({ id: run.nextId++, kind: "bumper", level: 3, slot: -1, spent: 0 });
  });
  for (const vp of [
    { width: 1100, height: 900 },
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(vp);
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    if (await page.locator("#btn-shop").count()) await page.click("#btn-shop");
    else if (!(await page.locator("#editor").count())) await openShop(page, 5000);
    else {
      await page.click("[data-tab='facility']");
      await page.click("[data-tab='shop']");
    }
    const sc = await page.evaluate(() => {
      const o = document.getElementById("overlay") as HTMLElement;
      return { scroll: o.scrollHeight, client: o.clientHeight };
    });
    expect(sc.scroll, `${vp.width}x${vp.height} でスクロールが出ている`).toBeLessThanOrEqual(sc.client + 1);
    await evidence.capture(`ショップ ${vp.width}x${vp.height}（スクロールなし）`);
  }
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.click("[data-tab='facility']");
  await page.click("[data-tab='shop']");
  // タップで強化
  const id = await page.evaluate(() => window.__pinball.run.objects[0].id);
  const lv0 = (await levelOf(page, id)) ?? 0;
  const pt = await objectPoint(page, id);
  await page.mouse.click(pt.x, pt.y);
  expect(await levelOf(page, id)).toBe(lv0 + 1);
  // 長押しで連続強化
  await page.mouse.move(pt.x, pt.y);
  await page.mouse.down();
  await page.waitForTimeout(900);
  await page.mouse.up();
  expect(await levelOf(page, id)).toBeGreaterThan(lv0 + 3);
  await evidence.capture("タップ・長押しで強化");
  // おまかせ強化でお金が減り、最安の強化費より少なくなる
  const before = await page.evaluate(() => window.__pinball.run.money);
  await page.click("#btn-auto-up");
  await expect(page.locator("#btn-auto-up")).toBeDisabled({ timeout: 20_000 });
  const after = await page.evaluate(() => window.__pinball.run.money);
  expect(after).toBeLessThan(before);
  await evidence.capture("おまかせ強化のあと");
  expect(errors).toEqual([]);
});

test("REQ-022: スキルスロットの購入・入れ替え・枠追加とHUD表示", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page, "kuro");
  await expect(page.locator("#skill-subs")).toHaveText("□");
  await openShop(page, 300);
  await page.click("[data-tab='skill']");
  await evidence.capture("スキルタブ（追加スキルが並ぶ）");
  await page.click("#btn-skillbuy");
  expect(await page.evaluate(() => window.__pinball.run.subSkills.length)).toBe(1);
  await page.click("[data-subskill='0']");
  expect(await page.evaluate(() => window.__pinball.run.subSkills[0].level)).toBe(2);
  // 満杯で次のスキル → 入れ替え
  await page.evaluate(() => {
    const r = window.__pinball.run;
    r.shop.skillOffer = r.subSkills[0].kind === "shower" ? "thunder" : "shower";
  });
  await page.click("[data-tab='skill']");
  await page.click("#btn-skillbuy");
  await expect(page.locator(".skill-slot.replacing")).toHaveCount(1);
  await evidence.capture("入れ替え相手を選ぶ");
  await page.click("[data-subskill='0']");
  expect(await page.evaluate(() => window.__pinball.run.subSkills[0].level)).toBe(1);
  await page.click("#btn-skillslot");
  expect(await page.evaluate(() => window.__pinball.run.skillSlots)).toBe(2);
  await evidence.capture("枠を追加");
  await page.click("#btn-next");
  await expect(page.locator("#skill-subs")).toHaveText(/^\S+1 □$/);
  expect(errors).toEqual([]);
});

test("REQ-020: 売却箱へドラッグすると売れて、払った額の 7 割が戻る", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page);
  await openShop(page, 0);
  const { id, from, value } = await page.evaluate(() => {
    const g = window.__pinball;
    const o = g.run.objects.find((x) => x.kind === "bumper") ?? g.run.objects[0];
    const p = window.__slots[o.slot];
    return { id: o.id, from: { x: p.x, y: p.y - 70 }, value: Math.floor(o.spent * 0.7) };
  });
  expect(value).toBeGreaterThan(0);
  // 売却箱（倉庫トレイ 1 行目の右端。論理座標 x≈434, y≈525）
  const box = await editorPoint(page, 434, 525);
  const p0 = await editorPoint(page, from.x, from.y);
  await page.mouse.move(p0.x, p0.y);
  await page.mouse.down();
  await page.mouse.move((p0.x + box.x) / 2, (p0.y + box.y) / 2, { steps: 5 });
  await page.mouse.move(box.x, box.y, { steps: 5 });
  await evidence.capture("売却箱の上（+$ が出る）");
  await page.mouse.up();
  const r = await page.evaluate((i) => {
    const run = window.__pinball.run;
    return { money: run.money, exists: run.objects.some((o) => o.id === i) };
  }, id);
  expect(r).toEqual({ money: value, exists: false });
  await expect(page.locator("#shop-money")).toHaveText(`$${value}`);
  await evidence.capture("売却後");
  await page.click("#btn-next");
  const colliderIds = await page.evaluate(() => window.__pinball.world.colliders.map((c) => c.objId));
  expect(colliderIds).not.toContain(id);
  expect(errors).toEqual([]);
});

test("REQ-021: ソケット付き商品・宝石を買って嵌める・外す・売る（宝石タブ）", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page);
  await openShop(page, 500);
  // 商品にソケットを付け、宝石枠を決める
  await page.evaluate(() => {
    const s = window.__pinball.run.shop;
    s.items = [
      { kind: "bumper", sold: false, sockets: 2 },
      { kind: "split", sold: false, sockets: 3 },
      { kind: "gemtoy", sold: false, sockets: 0 },
    ];
    s.gem = { gem: "ruby", rank: 3, sold: false };
  });
  await page.click("[data-tab='facility']");
  await page.click("[data-tab='shop']");
  await expect(page.locator(".item.legend")).toHaveCount(1);
  // CR-022: ソケット数とランクは名前と別のタグ行に出す（名前と一緒に「…」で切れない）
  await expect(page.locator(".item .sock-tag").first()).toHaveText("●×2");
  await expect(page.locator(".item .rank-tag").first()).toHaveText("レア");
  await expect(page.locator(".item .name").first()).toHaveText("バンパー");
  await expect(page.locator(".item").nth(2).locator(".sock-tag")).toHaveCount(0);
  await evidence.capture("ソケット付きの商品（枠色・ランク・●×n）");
  await page.click("[data-buy='0']");
  const objId = await page.evaluate(() => {
    const run = window.__pinball.run;
    const o = run.objects[run.objects.length - 1];
    return o.sockets?.length === 2 ? o.id : -1;
  });
  expect(objId).toBeGreaterThan(0);
  // 宝石タブ: 買う → 嵌める
  await page.click("[data-tab='gem']");
  await page.click("#btn-gem-buy");
  await expect(page.locator(".bag-gem")).toHaveCount(1);
  await expect(page.locator(".socket.ready")).toHaveCount(2);
  await evidence.capture("宝石を買って選んだところ");
  await page.click(`[data-socket='${objId}:0']`);
  const socketed = await page.evaluate(
    (id) => window.__pinball.run.objects.find((o) => o.id === id)?.sockets?.[0]?.gem ?? null,
    objId,
  );
  expect(socketed).toBe("ruby");
  await expect(page.locator(".bag-gem")).toHaveCount(0);
  await evidence.capture("宝石を嵌めた");
  // 外す → 売る（70%）
  await page.click(`[data-socket='${objId}:0']`);
  await expect(page.locator(".bag-gem")).toHaveCount(1);
  await page.click(".bag-gem");
  const { before, value } = await page.evaluate(() => {
    const run = window.__pinball.run;
    return { before: run.money, value: Math.floor(run.gems[0].spent * 0.7) };
  });
  // CR-028: 「売る」ボタンが情報行からはみ出して隠れていない（PC 幅）
  const clip = await page.evaluate(() => {
    const b = (document.getElementById("btn-gem-sell") as HTMLElement).getBoundingClientRect();
    const i = (document.querySelector(".gem-info") as HTMLElement).getBoundingClientRect();
    return { btnBottom: b.bottom, infoBottom: i.bottom, btnRight: b.right, infoRight: i.right };
  });
  expect(clip.btnBottom).toBeLessThanOrEqual(clip.infoBottom + 1);
  expect(clip.btnRight).toBeLessThanOrEqual(clip.infoRight + 1);
  await page.click("#btn-gem-sell");
  const after = await page.evaluate(() => window.__pinball.run.money);
  expect(after - before).toBe(value);
  // スマホ幅でもスクロールが出ない
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await page.click("[data-tab='shop']");
  await page.click("[data-tab='gem']");
  await evidence.capture("宝石タブ（スマホ幅）");
  expect(errors).toEqual([]);
});

test("CR-024: ショップの枠はどのタブでも同じ大きさで、リロールはどのタブでも同じ場所から押せる", async ({
  page,
  evidence,
}) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page);
  await openShop(page, 5000);
  for (const vp of [
    { width: 1100, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(vp);
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    const boxes: { tab: string; card: number[]; reroll: number[]; next: number[] }[] = [];
    for (const tab of ["shop", "facility", "gem", "skill"]) {
      await page.click(`[data-tab='${tab}']`);
      // CR-025: タブを切り替えても枠は縮んで弾まない
      await expect(page.locator(".shop-card")).toHaveCSS("animation-name", "none");
      const r = await page.evaluate(() => {
        const rect = (sel: string) => {
          const b = (document.querySelector(sel) as HTMLElement).getBoundingClientRect();
          return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)];
        };
        return { card: rect(".shop-card"), reroll: rect("#btn-reroll"), next: rect("#btn-next") };
      });
      boxes.push({ tab, ...r });
      // 枠の中に収まっている（下端の「次へ」が枠からはみ出さない）
      expect(r.next[1] + r.next[3]).toBeLessThanOrEqual(r.card[1] + r.card[3] + 1);
    }
    for (const b of boxes.slice(1)) {
      expect(b.card, `${vp.width}: ${b.tab} タブで枠の大きさが変わった`).toEqual(boxes[0].card);
      expect(b.reroll, `${vp.width}: ${b.tab} タブでリロールの位置が変わった`).toEqual(boxes[0].reroll);
    }
    await evidence.capture(`CR-024 ショップ枠 ${vp.width}x${vp.height}（スキルタブ）`);
  }
  // スキルタブのままリロールできる（タブはそのまま・商品は引き直される）
  const before = await page.evaluate(() => window.__pinball.run.shop.rerolls);
  await page.click("#btn-reroll");
  expect(await page.evaluate(() => window.__pinball.run.shop.rerolls)).toBe(before + 1);
  await expect(page.locator("[data-tab='skill']")).toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("CR-027: ショップ表示中は R キーでリロールできる（リピート・修飾キー・お金不足・ショップ外では無反応）", async ({
  page,
  evidence,
}) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page);
  // プレイ中の R は何もしない
  await page.keyboard.press("KeyR");
  expect(await page.evaluate(() => window.__pinball.phase)).toBe("play");
  await openShop(page, 5000);
  const rerolls = () => page.evaluate(() => window.__pinball.run.shop.rerolls);
  const before = await rerolls();
  await expect(page.locator("#btn-reroll kbd")).toHaveText("R");
  await page.keyboard.press("KeyR");
  expect(await rerolls()).toBe(before + 1);
  // 押しっぱなし（オートリピート）では増えない
  await page.evaluate(() =>
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyR", key: "r", repeat: true })),
  );
  // Ctrl+R 相当（再読み込み）は横取りしない
  await page.evaluate(() =>
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyR", key: "r", ctrlKey: true })),
  );
  expect(await rerolls()).toBe(before + 1);
  // 別のタブでも効く
  await page.click("[data-tab='gem']");
  await page.keyboard.press("KeyR");
  expect(await rerolls()).toBe(before + 2);
  await evidence.capture("CR-027 R キーでリロール後（宝石タブ）");
  // お金が足りないときは何もしない
  await page.evaluate(() => {
    window.__pinball.run.money = 0;
  });
  await page.click("[data-tab='shop']");
  await expect(page.locator("#btn-reroll")).toBeDisabled();
  await page.keyboard.press("KeyR");
  expect(await rerolls()).toBe(before + 2);
  expect(errors).toEqual([]);
});

test("CR-028: 宝石タブは一覧だけスクロールし、宝石袋は下に固定。付け外ししてもスクロール位置が戻らない", async ({
  page,
  evidence,
}) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page);
  await openShop(page, 500);
  // ソケット付きオブジェクト 12 個（倉庫）と宝石 6 個
  await page.evaluate(() => {
    const run = window.__pinball.run;
    for (let i = 0; i < 12; i++)
      run.objects.push({
        id: run.nextId++,
        kind: "bumper",
        level: 1,
        slot: -1,
        spent: 10,
        sockets: [null, null],
      });
    for (let i = 0; i < 6; i++) run.gems.push({ id: 900 + i, gem: "ruby", rank: 2, spent: 20 });
  });
  for (const vp of [
    { width: 1100, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(vp);
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    await page.click("[data-tab='facility']");
    await page.click("[data-tab='gem']");
    await page.click(".bag-gem");
    const box = await page.evaluate(() => {
      const r = (s: string) => (document.querySelector(s) as HTMLElement).getBoundingClientRect();
      const h = document.querySelector(".gem-holders") as HTMLElement;
      return {
        card: r(".shop-card").bottom,
        bag: r(".gem-bag").bottom,
        sell: r("#btn-gem-sell").bottom,
        next: r("#btn-next").bottom,
        scrollable: h.scrollHeight > h.clientHeight,
        bodyScroll: (document.querySelector(".shop-body") as HTMLElement).scrollTop,
      };
    });
    // 宝石袋・売る・次へは枠の中に見えていて、スクロールするのは一覧だけ
    expect(box.scrollable, `${vp.width}: 一覧がスクロールしない`).toBe(true);
    expect(box.sell).toBeLessThanOrEqual(box.card);
    expect(box.next).toBeLessThanOrEqual(box.card);
    expect(box.bag).toBeLessThanOrEqual(box.card);
    expect(box.bodyScroll).toBe(0);
    // 一覧を下までスクロールして、一番下のオブジェクトに嵌める → 外す
    const top = await page.evaluate(() => {
      const h = document.querySelector(".gem-holders") as HTMLElement;
      h.scrollTop = h.scrollHeight;
      return h.scrollTop;
    });
    expect(top).toBeGreaterThan(0);
    // 下の情報行の高さが変わると「一番下」の位置が数 px ずれるので、上に戻っていないことを見る
    const scrollTop = () =>
      page.evaluate(() => (document.querySelector(".gem-holders") as HTMLElement).scrollTop);
    await page.locator(".gem-holders .socket").last().click();
    expect(await scrollTop()).toBeGreaterThan(top - 40);
    await page.locator(".gem-holders .socket").last().click();
    expect(await scrollTop()).toBeGreaterThan(top - 40);
    await evidence.capture(`CR-028 宝石タブ ${vp.width}x${vp.height}`);
  }
  expect(errors).toEqual([]);
});

test("CR-029: ショップ表示中は 1〜4 / Q・E キーでタブを切り替えられる", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page);
  await openShop(page, 5000);
  const on = page.locator(".tabs .tab.on");
  await expect(on).toHaveAttribute("data-tab", "shop");
  await expect(page.locator("[data-tab='gem'] .tab-key")).toHaveText("3");
  // 数字キーで直接
  for (const [key, tab] of [
    ["Digit2", "facility"],
    ["Digit3", "gem"],
    ["Digit4", "skill"],
    ["Numpad1", "shop"],
  ] as const) {
    await page.keyboard.press(key);
    await expect(on).toHaveAttribute("data-tab", tab);
  }
  // Q / E で左右（端で折り返す）
  await page.keyboard.press("KeyQ");
  await expect(on).toHaveAttribute("data-tab", "skill");
  await page.keyboard.press("KeyE");
  await expect(on).toHaveAttribute("data-tab", "shop");
  await page.keyboard.press("KeyE");
  await expect(on).toHaveAttribute("data-tab", "facility");
  await evidence.capture("CR-029 E キーで施設タブ");
  // オートリピート・修飾キー付きは無視
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE", key: "e", repeat: true }));
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Digit4", key: "4", ctrlKey: true }));
  });
  await expect(on).toHaveAttribute("data-tab", "facility");
  // R のリロールも引き続き効く（CR-027）
  const before = await page.evaluate(() => window.__pinball.run.shop.rerolls);
  await page.keyboard.press("KeyR");
  expect(await page.evaluate(() => window.__pinball.run.shop.rerolls)).toBe(before + 1);
  // ショップを出たら数字キーは何もしない
  await page.click("#btn-next");
  await page.keyboard.press("Digit3");
  expect(await page.evaluate(() => window.__pinball.phase)).not.toBe("shop");
  expect(errors).toEqual([]);
});

test("CR-031: 宝石タブ・強化タブの絞り込み（種類・空きあり・宝石の種類・強化できる）", async ({
  page,
  evidence,
}) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page);
  await openShop(page, 500);
  await page.evaluate(() => {
    const run = window.__pinball.run;
    for (const [kind, sockets] of [
      ["bumper", [null, null]],
      ["bumper", [{ id: 950, gem: "topaz", rank: 1, spent: 7 }]],
      ["bomb", [null]],
      ["coin", [null]],
    ] as const)
      run.objects.push({
        id: run.nextId++,
        kind,
        level: 1,
        slot: -1,
        spent: 10,
        sockets: sockets.map((s) => (s ? { ...s } : null)),
      });
    run.gems.push(
      { id: 900, gem: "ruby", rank: 1, spent: 6 },
      { id: 901, gem: "topaz", rank: 3, spent: 7 },
      { id: 902, gem: "ruby", rank: 2, spent: 6 },
    );
  });
  for (const vp of [
    { width: 1100, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(vp);
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    await page.click("[data-tab='facility']");
    await page.click("[data-tab='gem']");
    const holders = page.locator(".gem-holders .owned-row");
    await expect(holders).toHaveCount(4);
    // 種類で絞る → 空きありも重ねる
    await page.click(".filter-row[data-row='gem'] [data-fkind='bumper']");
    await expect(holders).toHaveCount(2);
    await page.click("[data-ffree]");
    await expect(holders).toHaveCount(1);
    // 宝石袋: ランクの高い順・種類で絞る
    const bag = page.locator(".gem-bag .bag-gem");
    await expect(bag).toHaveCount(3);
    expect(await bag.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.bag))).toEqual([
      "901",
      "902",
      "900",
    ]);
    await page.click("[data-fgem='ruby']");
    await expect(bag).toHaveCount(2);
    await evidence.capture(`CR-031 宝石タブ絞り込み ${vp.width}x${vp.height}`);
    // 札の列は 1 行で、宝石袋・次へは枠の中
    const box = await page.evaluate(() => {
      const r = (s: string) => (document.querySelector(s) as HTMLElement).getBoundingClientRect();
      return { card: r(".shop-card").bottom, next: r("#btn-next").bottom, chip: r(".filter-row").height };
    });
    expect(box.next).toBeLessThanOrEqual(box.card + 1);
    expect(box.chip).toBeGreaterThan(0);
    // 強化タブ: 種類は共通（バンパーが選ばれている）。スクロールは出ない
    await page.click("[data-tab='shop']");
    await expect(page.locator(".filter-row[data-row='up'] .chip.on")).toContainText("バンパー");
    await expect(page.locator("#btn-auto-up")).toContainText("バンパー");
    const noScroll = await page.evaluate(() => {
      const b = document.querySelector(".shop-body") as HTMLElement;
      return b.scrollHeight <= b.clientHeight + 1;
    });
    expect(noScroll, `${vp.width}: 強化タブでスクロールが出た`).toBe(true);
    await evidence.capture(`CR-031 強化タブ絞り込み ${vp.width}x${vp.height}`);
    // 元に戻す
    await page.click(".filter-row[data-row='up'] [data-fkind='']");
    await page.click("[data-tab='gem']");
    await page.click("[data-ffree]");
    await page.click("[data-fgem='']");
  }
  // おまかせ強化は絞り込み中の種類だけを強化する
  await page.click("[data-tab='shop']");
  await page.click(".filter-row[data-row='up'] [data-fkind='bomb']");
  const lv = () =>
    page.evaluate(() =>
      window.__pinball.run.objects.map((o: { kind: string; level: number }) => `${o.kind}:${o.level}`),
    );
  const before = await lv();
  await page.click("#btn-auto-up");
  await page.waitForTimeout(1500);
  const after = await lv();
  const changed = after.filter((v: string, i: number) => v !== before[i]);
  expect(changed.length).toBeGreaterThan(0);
  expect(changed.every((v: string) => v.startsWith("bomb:"))).toBe(true);
  expect(errors).toEqual([]);
});

test("CR-030: オーバードライブを解放し、−／＋で下げ・上げできる", async ({ page, evidence }) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page);
  await openShop(page, 5000);
  await page.click("[data-tab='facility']");
  await expect(page.locator(".od-row")).toHaveCount(0);
  await page.evaluate(() => {
    window.__pinball.run.facilities.ballcap = 5;
  });
  await page.click("[data-tab='shop']");
  await page.click("[data-tab='facility']");
  await expect(page.locator(".od-row")).toContainText("自己責任");
  await page.click("#btn-odbuy");
  await page.click("#btn-odbuy");
  await expect(page.locator(".od-row")).toContainText("OD 2 / 2（上限 900 個）");
  await page.click("[data-od='down']");
  await expect(page.locator(".od-row")).toContainText("OD 1 / 2（上限 800 個）");
  await page.click("[data-od='down']");
  await expect(page.locator(".od-row")).toContainText("OD 0 / 2（上限 700 個）");
  await expect(page.locator("[data-od='down']")).toBeDisabled();
  await page.click("[data-od='up']");
  await expect(page.locator(".od-row")).toContainText("OD 1 / 2（上限 800 個）");
  expect(await page.evaluate(() => window.__pinball.ballCap())).toBe(800);
  await evidence.capture("オーバードライブ（OD 1 / 2）");
  expect(errors).toEqual([]);
});

test("Issue #46: 絞り込みの札は種類が多くても右にはみ出さず、全部押せる（スマホ幅）", async ({
  page,
  evidence,
}) => {
  const errors: string[] = [];
  await start(page, errors);
  await pickChar(page);
  await openShop(page, 500);
  // 9 種類すべてをソケット付きで持つ・宝石 6 種
  await page.evaluate(() => {
    const run = window.__pinball.run;
    for (const kind of ["peg", "bumper", "coin", "mult", "lucky", "bomb", "zap", "split", "gemtoy"] as const)
      run.objects.push({ id: run.nextId++, kind, level: 1, slot: -1, spent: 10, sockets: [null] });
    for (const [i, gem] of (
      ["ruby", "sapphire", "topaz", "amethyst", "emerald", "diamond"] as const
    ).entries())
      run.gems.push({ id: 900 + i, gem, rank: 1, spent: 6 });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  for (const tab of ["gem", "shop"]) {
    await page.click("[data-tab='facility']");
    await page.click(`[data-tab='${tab}']`);
    const bad = await page.evaluate(() => {
      const card = (document.querySelector(".shop-card") as HTMLElement).getBoundingClientRect();
      const out: string[] = [];
      for (const c of document.querySelectorAll<HTMLElement>(".filter-row .chip")) {
        const r = c.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (r.right > card.right + 0.5 || r.left < card.left - 0.5 || !hit || !c.contains(hit))
          out.push(c.textContent ?? "");
      }
      return out;
    });
    expect(bad, `${tab}: はみ出し・押せない札`).toEqual([]);
    // 強化タブはスクロールが出ない
    const noScroll = await page.evaluate(() => {
      const b = document.querySelector(".shop-body") as HTMLElement;
      return b.scrollHeight <= b.clientHeight + 1;
    });
    expect(noScroll).toBe(true);
    await evidence.capture(`Issue46 札の折り返し（${tab}）390x844`);
  }
  // 一番最後の札（分裂/宝石トイ）も押せる
  await page.click(".filter-row[data-row='up'] [data-fkind='gemtoy']");
  await expect(page.locator(".filter-row[data-row='up'] .chip.on")).toContainText("宝石トイ");
  expect(errors).toEqual([]);
});
