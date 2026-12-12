// CR-004 施設の効果測定（`pnpm sim`）。盤面を固定し、施設ごとに「下部にいる時間の割合」と「オブジェクトのヒット数/分」を比べる
import { it } from "vitest";
import { LIFT_ZONE } from "../../src/game/facilities";
import { Game } from "../../src/game/game";

const DT = 1 / 120;
const RUNS = 16;
const SECONDS = 60;

it("facilities sim", () => {
  const cfgs: Record<string, { lift: number; fan: number; kicker: number }> = {
    none: { lift: 0, fan: 0, kicker: 0 },
    lift1: { lift: 1, fan: 0, kicker: 0 },
    lift5: { lift: 5, fan: 0, kicker: 0 },
    fan1: { lift: 0, fan: 1, kicker: 0 },
    fan3: { lift: 0, fan: 3, kicker: 0 },
    kick3: { lift: 0, fan: 0, kicker: 3 },
    all3: { lift: 3, fan: 3, kicker: 3 },
  };
  const lines: string[] = [];
  for (const [name, fac] of Object.entries(cfgs)) {
    let bottom = 0;
    let alive = 0;
    let hits = 0;
    for (let n = 0; n < RUNS; n++) {
      const g = new Game({ hud() {}, roundEnd() {}, mascot() {} });
      g.newGame("mike");
      g.run.facilities = { ballcap: 0, ...fac };
      g.run.autoFlipperOwned = true;
      g.autoOn = true;
      g.startRound();
      g.run.ballsLeft = 999;
      g.targetReached = true; // 目標到達でラウンドを終わらせない
      const activate = g.activate.bind(g);
      g.activate = (id, b, d) => {
        hits++;
        activate(id, b, d);
      };
      for (let t = 0; t < SECONDS; t += DT) {
        if (g.world.plungerBall()) {
          g.chargeStart();
          g.charge = 0.7 + Math.random() * 0.3;
          g.chargeRelease();
        }
        g.update(DT);
        for (const b of g.world.balls) {
          if (b.onPlunger) continue;
          alive += DT;
          if (b.y > LIFT_ZONE.y0) bottom += DT;
        }
      }
    }
    lines.push(
      `${name.padEnd(6)} bottom=${((bottom / alive) * 100).toFixed(0)}% hits/min=${(hits / RUNS / (SECONDS / 60)).toFixed(0)}`,
    );
  }
  console.log(`--- facilities（下部 = y>${LIFT_ZONE.y0}）\n${lines.join("\n")}`);
}, 900_000);
