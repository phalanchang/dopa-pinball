// バランス調整用シミュレーター（`pnpm sim`）。素朴なボットが遊び、貪欲に買い物して到達ラウンドを出す
import { it } from "vitest";
import { Game } from "../../src/game/game";
import { upgradeCost } from "../../src/game/rules";
import { buyItem, upgradeObject } from "../../src/game/state";

it("balance sim", () => {
  const reached: number[] = [];
  const log: string[] = [];
  for (let run = 0; run < 12; run++) {
    const g = new Game({ hud() {}, roundEnd() {}, mascot() {} });
    g.newGame();
    const hold: Record<string, number> = { L: -1, R: -1 };
    let guard = 0;
    while (guard++ < 30) {
      let t = 0;
      while (g.phase === "play" && t < 900) {
        if (g.world.plungerBall() && !g.charging) {
          g.chargeStart();
          g.charge = 0.7 + Math.random() * 0.3;
          g.chargeRelease();
        }
        for (const f of g.world.flippers) {
          const k = f.side;
          hold[k] -= 1 / 120;
          const near = g.world.balls.some(
            (b) =>
              Math.hypot(b.x - f.px, b.y - f.py) < 75 &&
              b.y < f.py + 10 &&
              (k === "L" ? b.x < 225 : b.x > 217),
          );
          if (near && hold[k] < -0.25) hold[k] = 0.15;
          g.setFlipper(k, hold[k] > 0);
        }
        g.update(1 / 120);
        t += 1 / 120;
      }
      if (run === 0) log.push(`R${g.run.round} score=${g.run.score} money=${g.run.money} t=${Math.round(t)}`);
      if (g.phase !== "result") break;
      g.goShop();
      // 貪欲: 買えるだけ買う → 強化
      for (let i = 0; i < 3; i++) buyItem(g.run, i);
      for (const o of [...g.run.objects].sort(
        (a, b) => upgradeCost(a.kind, a.level) - upgradeCost(b.kind, b.level),
      ))
        upgradeObject(g.run, o.id);
      g.syncColliders();
      g.nextRound();
    }
    reached.push(g.run.round);
  }
  console.log(log.join("\n"));
  console.log("reached", reached.sort((a, b) => a - b).join(","));
}, 600000);
