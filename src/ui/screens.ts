// SCR-001 HUD / SCR-002 ショップ / SCR-003 キャラ選択 / タイトル・結果・ゲームオーバーのオーバーレイ（DOM）
import { sound } from "../audio/audio";
import { CATALOG, MAX_LEVEL, type ObjectKind } from "../game/catalog";
import { CHARACTERS, CHARACTER_IDS, type CharacterId } from "../game/characters";
import { FACILITIES, FACILITY_KINDS, FACILITY_MAX_LEVEL, type FacilityKind } from "../game/facilities";
import type { Game, RoundResult } from "../game/game";
import { loadBest } from "../game/records";
import {
  TIME_LIMIT_FROM_ROUND,
  TIME_LIMIT_SEC,
  comboMultiplier,
  rerollCost,
  targetScore,
} from "../game/rules";
import {
  type ActionResult,
  STORAGE,
  autoFlipperPrice,
  buyAutoFlipper,
  buyExtraBall,
  buyFacility,
  buyItem,
  extraBallPrice,
  facilityPrice,
  itemPrice,
  objectUpgradeCost,
  reroll,
  stored,
  target,
  upgradeObject,
} from "../game/state";
import { drawObject } from "../render/renderer";
import { PlacementEditor } from "./editor";
import { drawCat } from "./mascot";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

type ShopTab = "buy" | "place" | "facility";

function bestLine(): string {
  const b = loadBest();
  if (!b) return "";
  return `<p class="best">ベスト記録: ラウンド ${b.round}（${CHARACTERS[b.character].name}・累計 ${b.totalScore.toLocaleString()}）</p>`;
}

export class Screens {
  private overlay = $("overlay");
  private last = { score: -1, money: -1, combo: -1 };
  private tab: ShopTab = "buy";

  constructor(private game: Game) {}

  hud(): void {
    const g = this.game;
    const r = g.run;
    const tgt = target(r);
    $("hud-round").textContent = String(r.round);
    $("hud-target").textContent = tgt.toLocaleString();
    this.setBump("hud-score", r.score.toLocaleString(), r.score !== this.last.score);
    this.setBump("hud-money", `$${r.money.toLocaleString()}`, r.money !== this.last.money);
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
    // オートフリッパー
    const auto = $("btn-auto");
    auto.classList.toggle("locked", !r.autoFlipperOwned);
    auto.classList.toggle("on", g.autoActive);
    $("auto-state").textContent = !r.autoFlipperOwned ? "🔒" : g.autoOn ? "ON" : "OFF";
    this.tick();
  }

  /** 毎フレーム: スキルゲージと残り時間 */
  tick(): void {
    const g = this.game;
    const c = g.character;
    const btn = $("btn-skill");
    btn.style.setProperty("--char", c.color);
    $("skill-name").textContent = g.skillTime > 0 ? `${c.skillName} ${g.skillTime.toFixed(1)}s` : c.skillName;
    $("skill-fill").style.width = `${Math.round((g.skillTime > 0 ? 1 : g.skillCharge) * 100)}%`;
    btn.classList.toggle("ready", g.skillReady);
    btn.classList.toggle("active", g.skillTime > 0);
    const timer = $("timer");
    const show = g.timeLeft !== null && (g.phase === "play" || g.phase === "gameover");
    timer.classList.toggle("hidden", !show);
    if (show && g.timeLeft !== null) {
      $("timer-val").textContent = String(Math.ceil(g.timeLeft));
      timer.classList.toggle("warn", g.timeLeft <= 10 && !g.targetReached);
    }
  }

  charCard(id: CharacterId): void {
    const c = CHARACTERS[id];
    const el = $("char-card");
    el.innerHTML = `<b style="color:${c.color}">${c.name}</b>（${c.title}）<br>パッシブ: ${c.passive}<br>スキル「${c.skillName}」: ${c.skillDesc}`;
    el.classList.add("show");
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
      <p style="font-size:12px">ラウンド ${TIME_LIMIT_FROM_ROUND} から制限時間 ${TIME_LIMIT_SEC} 秒。どこまで進める？</p>
      ${bestLine()}
      <button class="btn" id="btn-start" type="button">START</button>
    `);
    el.querySelector("#btn-start")?.addEventListener("click", onStart);
  }

  /** SCR-003 キャラ選択 */
  select(onPick: (id: CharacterId) => void): void {
    const cards = CHARACTER_IDS.map((id) => {
      const c = CHARACTERS[id];
      return `
        <button class="char-opt" type="button" data-char="${id}" style="--c:${c.color}">
          <canvas data-portrait="${id}" width="160" height="160"></canvas>
          <div class="nm">${c.name}</div>
          <div class="tt">${c.title}</div>
          <div class="ds">🐾 ${c.passive}<br>⚡ <b>${c.skillName}</b>: ${c.skillDesc}</div>
        </button>`;
    }).join("");
    const el = this.show(`<h2>キャラクターを選ぶ</h2>${bestLine()}<div class="select-grid">${cards}</div>`);
    for (const cv of el.querySelectorAll<HTMLCanvasElement>("canvas[data-portrait]")) {
      const ctx = cv.getContext("2d");
      if (ctx) drawCat(ctx, CHARACTERS[cv.dataset.portrait as CharacterId].palette, "happy", 0.5, 0);
    }
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-char]")) {
      b.addEventListener("click", () => onPick(b.dataset.char as CharacterId));
    }
  }

  roundEnd(r: RoundResult, onNext: () => void, onRetry: () => void): void {
    const run = this.game.run;
    if (r.cleared) {
      const warn =
        run.round + 1 === TIME_LIMIT_FROM_ROUND
          ? `<p class="bad"><b>⏱ 次のラウンドから制限時間 ${TIME_LIMIT_SEC} 秒！</b></p>`
          : "";
      const el = this.show(`
        <h2 class="good">ROUND ${run.round} CLEAR!</h2>
        <div class="big-num">${r.score.toLocaleString()}</div>
        <p>目標 ${r.target.toLocaleString()}</p>
        <p>クリアボーナス <span class="money-txt">+$${r.reward - r.interest - r.ballBonus}</span>
         ／ 残りボール <span class="money-txt">+$${r.ballBonus}</span>
         ／ 利子 <span class="money-txt">+$${r.interest}</span></p>
        <p>所持金 <span class="money-txt">$${run.money.toLocaleString()}</span></p>
        ${warn}
        <button class="btn" id="btn-shop" type="button">ショップへ</button>
      `);
      el.querySelector("#btn-shop")?.addEventListener("click", onNext);
    } else {
      const el = this.show(`
        <h2 class="bad">${r.timeUp ? "TIME UP" : "GAME OVER"}</h2>
        <p>ラウンド ${run.round} で${r.timeUp ? "時間切れ" : "力尽きた"}…</p>
        <div class="big-num">到達ラウンド ${run.round}</div>
        ${r.newRecord ? '<p class="best">🏆 ベスト記録更新！</p>' : bestLine()}
        <p>スコア ${r.score.toLocaleString()} ／ 目標 ${r.target.toLocaleString()}</p>
        <p>累計 ${run.totalScore.toLocaleString()}</p>
        <button class="btn" id="btn-retry" type="button">もう一回</button>
      `);
      el.querySelector("#btn-retry")?.addEventListener("click", onRetry);
    }
  }

  shop(onDone: () => void): void {
    const g = this.game;
    const run = g.run;
    const tabs = `
      <div class="tabs">
        <button class="tab ${this.tab === "buy" ? "on" : ""}" data-tab="buy" type="button">買い物・強化</button>
        <button class="tab ${this.tab === "place" ? "on" : ""}" data-tab="place" type="button">配置</button>
        <button class="tab ${this.tab === "facility" ? "on" : ""}" data-tab="facility" type="button">施設・機能</button>
      </div>`;
    const body =
      this.tab === "buy" ? this.buyTab() : this.tab === "place" ? this.placeTab() : this.facilityTab();
    const nextLimit =
      run.round + 1 >= TIME_LIMIT_FROM_ROUND
        ? ` ／ <span class="bad">制限時間 ${TIME_LIMIT_SEC} 秒</span>`
        : "";
    const el = this.show(`
      <div class="shop-head">
        <h2 style="margin:0">SHOP</h2>
        <div>所持金 <span class="money-txt big-num">$${run.money.toLocaleString()}</span></div>
      </div>
      <p style="margin-top:0">次: ラウンド ${run.round + 1} ／ 目標 ${targetScore(run.round + 1).toLocaleString()}${nextLimit}</p>
      ${tabs}
      ${body}
      <div class="shop-foot">
        <span></span>
        <button class="btn" id="btn-next" type="button">次のラウンドへ ▶</button>
      </div>
    `);
    for (const t of el.querySelectorAll<HTMLButtonElement>("[data-tab]")) {
      t.addEventListener("click", () => {
        this.tab = t.dataset.tab as ShopTab;
        this.shop(onDone);
      });
    }
    el.querySelector("#btn-next")?.addEventListener("click", () => {
      this.tab = "buy";
      onDone();
    });
    const act = (res: ActionResult, after?: () => void) => {
      this.hud();
      this.shop(onDone);
      if (res.ok) {
        sound.play("buy");
        g.syncColliders();
        after?.();
      } else {
        sound.play("deny");
        this.toast(res.reason);
      }
    };
    // 買い物タブ
    for (const c of el.querySelectorAll<HTMLCanvasElement>("canvas[data-kind]")) {
      const ctx = c.getContext("2d");
      if (!ctx) continue;
      ctx.scale(2, 2);
      drawObject(ctx, c.dataset.kind as ObjectKind, 1, 28, 28, 0, 0);
    }
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-buy]")) {
      b.addEventListener("click", () => {
        const kind = run.shop.items[Number(b.dataset.buy)]?.kind;
        const res = buyItem(run, Number(b.dataset.buy));
        act(res, () => {
          if (kind) g.onBought(kind);
        });
      });
    }
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-up]")) {
      b.addEventListener("click", () => act(upgradeObject(run, Number(b.dataset.up))));
    }
    el.querySelector("#btn-reroll")?.addEventListener("click", () => act(reroll(run, g.rng)));
    el.querySelector("#btn-ball")?.addEventListener("click", () => act(buyExtraBall(run)));
    // 施設タブ
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-fac]")) {
      b.addEventListener("click", () => act(buyFacility(run, b.dataset.fac as FacilityKind)));
    }
    el.querySelector("#btn-autobuy")?.addEventListener("click", () =>
      act(buyAutoFlipper(run), () => {
        g.autoOn = true;
        this.hud();
      }),
    );
    // 配置タブ
    const cv = el.querySelector<HTMLCanvasElement>("#editor");
    if (cv) {
      new PlacementEditor(cv, run, (moved) => {
        if (!moved) return;
        sound.play("peg");
        g.syncColliders();
      });
    }
  }

  private buyTab(): string {
    const run = this.game.run;
    const items = run.shop.items
      .map((it, i) => {
        const p = itemPrice(run, it);
        return `
        <div class="item ${it.sold ? "sold" : ""}">
          <canvas data-kind="${it.kind}" width="112" height="112"></canvas>
          <div class="name">${CATALOG[it.kind].name}</div>
          <div class="desc">${CATALOG[it.kind].describe(1)}</div>
          <button class="btn" data-buy="${i}" type="button" ${it.sold || run.money < p ? "disabled" : ""}>
            ${it.sold ? "SOLD" : `$${p}`}
          </button>
        </div>`;
      })
      .join("");
    const owned = [...run.objects]
      .sort((a, b) => a.kind.localeCompare(b.kind) || b.level - a.level)
      .map((o) => {
        const max = o.level >= MAX_LEVEL;
        const cost = objectUpgradeCost(run, o);
        const def = CATALOG[o.kind];
        return `
        <div class="owned-row">
          <span class="dot" style="background:${def.color}"></span>
          <span class="grow">${def.name} <span class="lv">Lv${o.level}</span>${o.slot === STORAGE ? '<span class="tag-store">倉庫</span>' : ""}
            <small style="color:var(--muted)">${def.describe(o.level)}${max ? "" : ` → ${def.describe(o.level + 1)}`}</small></span>
          <button class="btn sub" data-up="${o.id}" type="button" ${max || run.money < cost ? "disabled" : ""}>
            ${max ? "MAX" : `強化 $${cost.toLocaleString()}`}
          </button>
        </div>`;
      })
      .join("");
    const ballCost = extraBallPrice(run);
    const rCost = rerollCost(run.shop.rerolls);
    return `
      <div class="shop-grid">${items}</div>
      <div class="shop-foot" style="margin-top:8px">
        <button class="btn sub" id="btn-reroll" type="button" ${run.money < rCost ? "disabled" : ""}>リロール $${rCost}</button>
        <button class="btn sub" id="btn-ball" type="button" ${run.money < ballCost ? "disabled" : ""}>ボール+1 $${ballCost}</button>
      </div>
      <div class="owned">${owned}</div>`;
  }

  private placeTab(): string {
    const n = stored(this.game.run).length;
    return `
      <p class="hint">オブジェクトをドラッグして好きな穴へ。重ねると入れ替え、下の倉庫へ落とすと取り外し（Lv はそのまま）。${n ? `倉庫に ${n} 個あります。` : ""}</p>
      <canvas id="editor"></canvas>`;
  }

  private facilityTab(): string {
    const run = this.game.run;
    const rows = FACILITY_KINDS.map((k) => {
      const def = FACILITIES[k];
      const lv = run.facilities[k];
      const max = lv >= FACILITY_MAX_LEVEL;
      const cost = facilityPrice(run, k);
      const now = lv > 0 ? `Lv${lv}: ${def.describe(lv)}` : "未建設";
      const next = max ? "" : ` → ${def.describe(lv + 1)}`;
      return `
        <div class="owned-row">
          <span class="dot" style="background:${def.color}"></span>
          <span class="grow"><b>${def.name}</b> <span class="lv">${lv > 0 ? `Lv${lv}` : ""}</span><br>
            <small style="color:var(--muted)">${now}${next}</small></span>
          <button class="btn sub" data-fac="${k}" type="button" ${max || run.money < cost ? "disabled" : ""}>
            ${max ? "MAX" : `${lv > 0 ? "強化" : "建設"} $${cost.toLocaleString()}`}
          </button>
        </div>`;
    }).join("");
    const ap = autoFlipperPrice(run);
    const auto = `
      <div class="owned-row">
        <span class="dot" style="background:#67e8f9"></span>
        <span class="grow"><b>オートフリッパー</b><br>
          <small style="color:var(--muted)">ボールが近づくと自動で弾く。解放後は AUTO ボタン / F キーで ON・OFF</small></span>
        <button class="btn sub" id="btn-autobuy" type="button" ${run.autoFlipperOwned || run.money < ap ? "disabled" : ""}>
          ${run.autoFlipperOwned ? "解放済み" : `解放 $${ap}`}
        </button>
      </div>`;
    return `<p class="hint">施設は盤面の決まった場所に建ち、下の方でもたつくボールを上へ戻します。</p>
      <div class="owned" style="max-height:none">${rows}${auto}</div>`;
  }

  private toast(msg: string): void {
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    this.overlay.appendChild(t);
    setTimeout(() => t.remove(), 1200);
  }
}
