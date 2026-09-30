// SCR-001 HUD / SCR-002 ショップ / タイトル・結果・ゲームオーバーのオーバーレイ（DOM）
import { sound } from "../audio/audio";
import { CATALOG, MAX_LEVEL, type ObjectKind } from "../game/catalog";
import type { Game, RoundResult } from "../game/game";
import { comboMultiplier, extraBallCost, rerollCost, targetScore, upgradeCost } from "../game/rules";
import {
  type ActionResult,
  buyExtraBall,
  buyItem,
  freeSlot,
  reroll,
  target,
  upgradeObject,
} from "../game/state";
import { drawObject } from "../render/renderer";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Screens {
  private overlay = $("overlay");
  private last = { score: -1, money: -1, combo: -1 };

  constructor(private game: Game) {}

  hud(): void {
    const g = this.game;
    const r = g.run;
    const tgt = target(r);
    $("hud-round").textContent = String(r.round);
    $("hud-target").textContent = tgt.toLocaleString();
    this.setBump("hud-score", r.score.toLocaleString(), r.score !== this.last.score);
    this.setBump("hud-money", `$${r.money}`, r.money !== this.last.money);
    this.setBump(
      "hud-combo",
      g.combo > 1 ? `×${comboMultiplier(g.combo).toFixed(2)}` : "-",
      g.combo !== this.last.combo && g.combo > 1,
    );
    $("hud-balls").textContent = String(r.ballsLeft);
    const bar = $("hud-bar");
    bar.style.width = `${Math.min(100, (r.score / tgt) * 100)}%`;
    bar.classList.toggle("done", r.score >= tgt);
    this.last = { score: r.score, money: r.money, combo: g.combo };
  }

  private setBump(id: string, text: string, bump: boolean): void {
    const el = $(id);
    if (el.textContent === text) return;
    el.textContent = text;
    if (bump) {
      el.classList.remove("bump");
      void el.offsetWidth;
      el.classList.add("bump");
    }
  }

  hide(): void {
    this.overlay.classList.remove("show");
    this.overlay.innerHTML = "";
  }

  private show(html: string): HTMLElement {
    this.overlay.innerHTML = `<div class="card">${html}</div>`;
    this.overlay.classList.add("show");
    return this.overlay;
  }

  title(onStart: () => void): void {
    const el = this.show(`
      <p>ドーパミン系ローグライト・ピンボール</p>
      <h1>DOPA PINBALL</h1>
      <p>オブジェクトに当てて<b class="money-txt">お金</b>と点数を稼ぎ、<br>ショップで盤面を育てよう！</p>
      <p style="font-size:12px">Space 長押しで発射 ／ ← → でフリッパー</p>
      <button class="btn" id="btn-start" type="button">START</button>
    `);
    el.querySelector("#btn-start")?.addEventListener("click", onStart);
  }

  roundEnd(r: RoundResult, onNext: () => void, onRetry: () => void): void {
    const run = this.game.run;
    if (r.cleared) {
      const el = this.show(`
        <h2 class="good">ROUND ${run.round} CLEAR!</h2>
        <div class="big-num">${r.score.toLocaleString()}</div>
        <p>目標 ${r.target.toLocaleString()}</p>
        <p>クリアボーナス <span class="money-txt">+$${r.reward - r.interest - r.ballBonus}</span>
         ／ 残りボール <span class="money-txt">+$${r.ballBonus}</span>
         ／ 利子 <span class="money-txt">+$${r.interest}</span></p>
        <p>所持金 <span class="money-txt">$${run.money}</span></p>
        <button class="btn" id="btn-shop" type="button">ショップへ</button>
      `);
      el.querySelector("#btn-shop")?.addEventListener("click", onNext);
    } else {
      const el = this.show(`
        <h2 class="bad">GAME OVER</h2>
        <p>ラウンド ${run.round} で力尽きた…</p>
        <p>スコア ${r.score.toLocaleString()} ／ 目標 ${r.target.toLocaleString()}</p>
        <div class="big-num">累計 ${run.totalScore.toLocaleString()}</div>
        <button class="btn" id="btn-retry" type="button">もう一回</button>
      `);
      el.querySelector("#btn-retry")?.addEventListener("click", onRetry);
    }
  }

  shop(onDone: () => void): void {
    const g = this.game;
    const run = g.run;
    const full = freeSlot(run) < 0;
    const items = run.shop.items
      .map(
        (it, i) => `
        <div class="item ${it.sold ? "sold" : ""}">
          <canvas data-kind="${it.kind}" width="112" height="112"></canvas>
          <div class="name">${CATALOG[it.kind].name}</div>
          <div class="desc">${CATALOG[it.kind].describe(1)}</div>
          <button class="btn" data-buy="${i}" type="button" ${it.sold || full || run.money < it.price ? "disabled" : ""}>
            ${it.sold ? "SOLD" : `$${it.price}`}
          </button>
        </div>`,
      )
      .join("");
    const owned = [...run.objects]
      .sort((a, b) => a.kind.localeCompare(b.kind) || b.level - a.level)
      .map((o) => {
        const max = o.level >= MAX_LEVEL;
        const cost = upgradeCost(o.kind, o.level);
        return `
        <div class="owned-row">
          <span class="dot" style="background:${CATALOG[o.kind].color}"></span>
          <span class="grow">${CATALOG[o.kind].name} <span class="lv">Lv${o.level}</span>
            <small style="color:var(--muted)">${CATALOG[o.kind].describe(o.level)}${max ? "" : ` → ${CATALOG[o.kind].describe(o.level + 1)}`}</small></span>
          <button class="btn sub" data-up="${o.id}" type="button" ${max || run.money < cost ? "disabled" : ""}>
            ${max ? "MAX" : `強化 $${cost}`}
          </button>
        </div>`;
      })
      .join("");
    const ballCost = extraBallCost(run.shop.extraBallsBought);
    const rCost = rerollCost(run.shop.rerolls);
    const el = this.show(`
      <div class="shop-head">
        <h2 style="margin:0">SHOP</h2>
        <div>所持金 <span class="money-txt big-num">$${run.money}</span></div>
      </div>
      <p style="margin-top:0">次: ラウンド ${run.round + 1} ／ 目標 ${targetScore(run.round + 1).toLocaleString()}${full ? ' ／ <span class="bad">盤面いっぱい</span>' : ""}</p>
      <div class="shop-grid">${items}</div>
      <div class="owned">${owned}</div>
      <div class="shop-foot">
        <button class="btn sub" id="btn-reroll" type="button" ${run.money < rCost ? "disabled" : ""}>リロール $${rCost}</button>
        <button class="btn sub" id="btn-ball" type="button" ${run.money < ballCost ? "disabled" : ""}>ボール+1 $${ballCost}</button>
        <button class="btn" id="btn-next" type="button">次のラウンドへ ▶</button>
      </div>
    `);
    for (const c of el.querySelectorAll<HTMLCanvasElement>("canvas[data-kind]")) {
      const ctx = c.getContext("2d");
      if (!ctx) continue;
      ctx.scale(2, 2);
      drawObject(ctx, c.dataset.kind as ObjectKind, 1, 28, 28, 0, 0);
    }
    const act = (res: ActionResult) => {
      this.hud();
      this.shop(onDone);
      if (res.ok) {
        sound.play("buy");
        g.syncColliders();
      } else {
        sound.play("deny");
        this.toast(res.reason);
      }
    };
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-buy]")) {
      b.addEventListener("click", () => {
        const kind = run.shop.items[Number(b.dataset.buy)]?.kind;
        const res = buyItem(run, Number(b.dataset.buy));
        if (res.ok && kind) g.onBought(kind);
        act(res);
      });
    }
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-up]")) {
      b.addEventListener("click", () => act(upgradeObject(run, Number(b.dataset.up))));
    }
    el.querySelector("#btn-reroll")?.addEventListener("click", () => act(reroll(run, g.rng)));
    el.querySelector("#btn-ball")?.addEventListener("click", () => act(buyExtraBall(run)));
    el.querySelector("#btn-next")?.addEventListener("click", onDone);
  }

  private toast(msg: string): void {
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    this.overlay.appendChild(t);
    setTimeout(() => t.remove(), 1200);
  }
}
