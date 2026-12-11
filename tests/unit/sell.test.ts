// CR-014 / REQ-020 売却
import { describe, expect, it } from "vitest";
import { CATALOG } from "../../src/game/catalog";
import {
  buyItem,
  newRun,
  objectUpgradeCost,
  placed,
  sellObject,
  sellValue,
  upgradeObject,
} from "../../src/game/state";

describe("CR-014 売却", () => {
  it("買った額＋強化費の 7 割（切り捨て）が戻り、オブジェクトは消える", () => {
    const run = newRun(20);
    run.money = 1000;
    run.shop.items = [{ kind: "bumper", sold: false }];
    expect(buyItem(run, 0).ok).toBe(true);
    const o = run.objects[run.objects.length - 1];
    const paid = CATALOG.bumper.price;
    const up1 = objectUpgradeCost(run, o);
    upgradeObject(run, o.id);
    const up2 = objectUpgradeCost(run, o);
    upgradeObject(run, o.id);
    expect(o.spent).toBe(paid + up1 + up2);
    const before = run.money;
    const value = Math.floor((paid + up1 + up2) * 0.7);
    expect(sellValue(o)).toBe(value);
    expect(sellObject(run, o.id).ok).toBe(true);
    expect(run.money).toBe(before + value);
    expect(run.objects.find((x) => x.id === o.id)).toBeUndefined();
  });

  it("開始時の物は定価の 7 割で売れる", () => {
    const run = newRun(20);
    const o = run.objects[0];
    expect(sellValue(o)).toBe(Math.floor(CATALOG[o.kind].price * 0.7));
  });

  it("シロは割引後に払った額の 7 割", () => {
    const run = newRun(20, "shiro");
    run.money = 1000;
    run.shop.items = [{ kind: "bumper", sold: false }];
    const m = run.money;
    buyItem(run, 0);
    const o = run.objects[run.objects.length - 1];
    expect(o.spent).toBe(m - run.money);
  });

  it("盤上の物を売ると placed から消える。無い id は失敗", () => {
    const run = newRun(20);
    const o = placed(run)[0];
    sellObject(run, o.id);
    expect(placed(run).some((x) => x.id === o.id)).toBe(false);
    expect(sellObject(run, 9999).ok).toBe(false);
  });
});
