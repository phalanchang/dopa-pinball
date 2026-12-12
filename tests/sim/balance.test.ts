// バランス調整用シミュレーター（`pnpm sim`）。素朴なボットが遊び、貪欲に買い物して到達ラウンドを出す
import { it } from "vitest";
import { CHARACTER_IDS, type CharacterId } from "../../src/game/characters";
import { FACILITY_KINDS, LIFT_ZONE } from "../../src/game/facilities";
import { Game } from "../../src/game/game";
import { upgradeCost } from "../../src/game/rules";
import { buyAutoFlipper, buyFacility, buyItem, upgradeObject } from "../../src/game/state";

const DT = 1 / 120;

interface RoundStat {
  t: number;
  bottomRatio: number;
}

/** 1 ラウンド遊ぶ。オートフリッパー相当のボットで操作し、スキルはたまったら即使う */
function playRound(g: Game, useFacilities: boolean): RoundStat {
  g.run.autoFlipperOwned = true;
  g.autoOn = true;
  if (!useFacilities) g.world.facilities = { lift: 0, fan: 0, kicker: 0, ballcap: 0 };
  let t = 0;
  let ballTime = 0;
  let bottomTime = 0;
  while (g.phase === "play" && t < 900) {
    if (g.world.plungerBall() && !g.charging) {
      g.chargeStart();
      g.charge = 0.7 + Math.random() * 0.3;
      g.chargeRelease();
    }
    if (g.skillReady) g.useSkill();
    g.update(DT);
    t += DT;
    for (const b of g.world.balls) {
      if (b.onPlunger) continue;
      ballTime += DT;
      if (b.y > LIFT_ZONE.y0) bottomTime += DT;
    }
  }
  return { t, bottomRatio: ballTime > 0 ? bottomTime / ballTime : 0 };
}

function shop(g: Game, useFacilities: boolean): void {
  g.goShop();
  const run = g.run;
  if (useFacilities) {
    buyAutoFlipper(run);
    for (const k of FACILITY_KINDS) buyFacility(run, k);
  }
  for (let i = 0; i < 3; i++) buyItem(run, i);
  for (const o of [...run.objects].sort(
    (a, b) => upgradeCost(a.kind, a.level) - upgradeCost(b.kind, b.level),
  ))
    upgradeObject(run, o.id);
  g.syncColliders();
  g.nextRound();
}

function fullRun(ch: CharacterId, useFacilities: boolean) {
  const g = new Game({ hud() {}, roundEnd() {}, mascot() {} });
  g.newGame(ch);
  const stats: RoundStat[] = [];
  for (let guard = 0; guard < 40; guard++) {
    stats.push(playRound(g, useFacilities));
    if (g.phase !== "result") break;
    shop(g, useFacilities);
  }
  return { round: g.run.round, stats, balls: g.world.balls.length };
}

it("balance sim", () => {
  for (const useFac of [false, true]) {
    const lines: string[] = [];
    for (const ch of CHARACTER_IDS) {
      const reached: number[] = [];
      let bottom = 0;
      let rounds = 0;
      let time = 0;
      for (let n = 0; n < 4; n++) {
        const r = fullRun(ch, useFac);
        reached.push(r.round);
        for (const s of r.stats) {
          bottom += s.bottomRatio;
          time += s.t;
          rounds++;
        }
      }
      lines.push(
        `${ch.padEnd(6)} reached=${reached.sort((a, b) => a - b).join(",")} avgRoundSec=${(time / rounds).toFixed(0)} bottomRatio=${((bottom / rounds) * 100).toFixed(0)}%`,
      );
    }
    console.log(`--- facilities=${useFac}\n${lines.join("\n")}`);
  }
}, 1_200_000);
