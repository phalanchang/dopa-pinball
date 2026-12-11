// CR-017 / DAT-006・FNC-019 版と保存キー
import { describe, expect, it } from "vitest";
import { KEY } from "../../src/game/records";
import { CLASSIC_PATH, VERSION, storageKey } from "../../src/game/version";

describe("版と保存キー（CR-017）", () => {
  it("新バージョンは v2", () => {
    expect(VERSION).toBe("v2");
  });
  it("保存キーは版ごとに分かれる", () => {
    expect(storageKey("best")).toBe("dopa-pinball-best:v2");
    expect(storageKey("runs", "classic")).toBe("dopa-pinball-runs:classic");
  });
  it("新バージョンのベスト記録はクラシックのキー（dopa-pinball-best）を使わない", () => {
    expect(KEY).toBe("dopa-pinball-best:v2");
    expect(KEY).not.toBe("dopa-pinball-best");
  });
  it("クラシックは ./classic/ に置く", () => {
    expect(CLASSIC_PATH).toBe("./classic/");
  });
});
