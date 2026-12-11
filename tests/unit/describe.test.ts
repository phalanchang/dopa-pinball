import { describe, expect, it } from "vitest";
import { CATALOG } from "../../src/game/catalog";
import { FACILITIES } from "../../src/game/facilities";
import { diffDescribe } from "../../src/ui/describe";

describe("diffDescribe（SCR-002 / CR-012: 変わる数字だけを「今 → 次」で見せる）", () => {
  it("変わる数字だけを強調し、文は 1 回だけ出す", () => {
    expect(diffDescribe(CATALOG.bumper.describe(5), CATALOG.bumper.describe(6))).toBe(
      '+<b class="chg">50 → 60</b> 点・強く弾く',
    );
  });

  it("数字が複数あっても、変わった所だけを強調する", () => {
    const out = diffDescribe(FACILITIES.kicker.describe(1), FACILITIES.kicker.describe(2));
    expect(out).toBe('フリッパー間のボールを跳ね上げる（<b class="chg">8.0 → 6.5</b> 秒ごと）');
  });

  it("変わらないときはそのまま", () => {
    expect(diffDescribe("+10 点", "+10 点")).toBe("+10 点");
  });

  it("文の形が違うときは「今 → 次」を並べる", () => {
    expect(diffDescribe("+10 点", "ボールが増える")).toBe('+10 点 → <b class="chg">ボールが増える</b>');
  });
});
