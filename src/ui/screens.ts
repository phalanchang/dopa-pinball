// SCR-001 HUD / SCR-002 ショップ（CR-016 スキル欄）/ SCR-003 キャラ選択 / タイトル・結果・ゲームオーバーのオーバーレイ（DOM）
import { sound } from "../audio/audio";
import { CATALOG, MAX_LEVEL, type ObjectInstance, type ObjectKind } from "../game/catalog";
import { CHARACTERS, CHARACTER_IDS, type CharacterId } from "../game/characters";
import {
  FACILITIES,
  FACILITY_KINDS,
  FACILITY_MAX_LEVEL,
  type FacilityKind,
  OVERDRIVE_MAX_LEVEL,
  ballCapWith,
} from "../game/facilities";
import type { Game, RoundResult } from "../game/game";
import {
  GEMS,
  type GemInstance,
  type GemKind,
  type GemRank,
  OBJ_RANKS,
  RANKS,
  describeGem,
  gemName,
  rankOf,
} from "../game/gems";
import { loadBest } from "../game/records";
import {
  TIME_LIMIT_FROM_ROUND,
  TIME_LIMIT_SEC,
  comboMultiplier,
  rerollCost,
  targetScore,
} from "../game/rules";
import { SUB_SKILLS, SUB_SKILL_MAX_LEVEL } from "../game/skills";
import {
  type ActionResult,
  type RunState,
  STORAGE,
  autoFlipperPrice,
  autoSkillPrice,
  buyAutoFlipper,
  buyAutoSkill,
  buyExtraBall,
  buyFacility,
  buyGem,
  buyItem,
  buyOverdrive,
  buySkillSlot,
  buySubSkill,
  extraBallPrice,
  facilityPrice,
  gemSellValue,
  itemPrice,
  objectUpgradeCost,
  overdrivePrice,
  reroll,
  sellGem,
  sellObject,
  sellValue,
  setOverdrive,
  shopGemPrice,
  skillSlotPrice,
  socketGem,
  subSkillPrice,
  subSkillUpgradeCost,
  target,
  unsocketGem,
  upgradeObject,
  upgradeSubSkill,
} from "../game/state";
import {
  type RunRecord,
  STATS,
  type StatKey,
  formatSec,
  loadRuns,
  loadTotals,
  objectRanking,
  ranking,
} from "../game/stats";
import { skillTipSeen } from "../game/tips";
import { VERSION } from "../game/version";
import { locale, t } from "../i18n";
import { fetchRanking } from "../ranking";
import { drawGem, drawObject } from "../render/renderer";
import { diffDescribe } from "./describe";
import { PlacementEditor } from "./editor";
import {
  type ShopFilter,
  effectiveKind,
  emptyFilter,
  filterBag,
  filterHolders,
  gemKindCounts,
  hasFreeSocket,
  matchUpgrade,
  objectKindCounts,
} from "./filter";
import { drawCat } from "./mascot";

const money = (v: string) => `<span class="money-txt">${v}</span>`;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

type ShopTab = "shop" | "facility" | "gem" | "skill";
/** ショップのタブの並び（CR-029: 1〜4 キーはこの順） */
const SHOP_TABS: readonly ShopTab[] = ["shop", "facility", "gem", "skill"];

const diamonds = (rank: GemRank) => "◆".repeat(rank);
/** CR-022: 商品名は省略しない。6 文字以上は 3 文字目の後で折り返す（コイン／バンパー） */
const wrapName = (name: string) =>
  locale() === "ja" && name.length > 5
    ? `<span class="nm">${name.slice(0, 3)}</span><span class="nm">${name.slice(3)}</span>`
    : name;

const hint = () => `<div class="oi-hint">${t("hint.editHtml")}</div>`;

/** いちばん安く強化できるオブジェクト（買えなければ null） */
function cheapestUpgrade(run: RunState, only?: (o: ObjectInstance) => boolean): ObjectInstance | null {
  let best: ObjectInstance | null = null;
  let bestCost = Number.POSITIVE_INFINITY;
  for (const o of run.objects) {
    if (o.level >= MAX_LEVEL) continue;
    // CR-031: 絞り込み中は合う物だけ
    if (only && !only(o)) continue;
    const c = objectUpgradeCost(run, o);
    if (c <= run.money && c < bestCost) {
      best = o;
      bestCost = c;
    }
  }
  return best;
}

function bestLine(): string {
  const b = loadBest();
  if (!b) return "";
  return `<p class="best">${t("best.line", { version: t(`version.${VERSION}`), round: b.round, name: CHARACTERS[b.character].name, total: b.totalScore.toLocaleString() })}</p>`;
}

/** CR-018 SCR-004 ゲームオーバーのこのプレイの統計＋ランクイン */
function statsBlock(r: RoundResult): string {
  const rec = r.record;
  if (!rec) return "";
  const show: StatKey[] = ["totalScore", "moneyEarned", "cloneScore", "playSec"];
  const cells = show
    .map((k) => {
      const d = STATS.find((s) => s.key === k);
      return d ? `<div><span>${d.name}</span><b>${d.format(rec[k])}</b></div>` : "";
    })
    .join("");
  const ranked = STATS.filter((s) => r.ranks?.[s.key])
    .map((s) => {
      const n = r.ranks?.[s.key] ?? 0;
      return `<span class="rank-in">${n === 1 ? "🏆" : "🏅"} ${t("rank.in", { stat: s.name, n })}</span>`;
    })
    .join("");
  return `<div class="run-stats">${cells}</div>${ranked ? `<p class="rank-ins">${ranked}</p>` : ""}`;
}

/** CR-026 SCR-004 ゲームオーバーのオブジェクト別成績（獲得ポイント順） */
function objectBlock(run: RunState): string {
  const rows = objectRanking(run.objStats);
  if (!rows.length) return "";
  const top = Math.max(1, rows[0].points);
  // お金を稼いだ種類が 1 つでもあれば、列をそろえるため全行にお金の欄を置く
  const anyMoney = rows.some((r) => r.money > 0);
  const lines = rows
    .map((r, i) => {
      const def = CATALOG[r.kind];
      const w = Math.max(2, Math.round((r.points / top) * 100));
      const money = anyMoney
        ? `<span class="os-money">${r.money > 0 ? `$${r.money.toLocaleString()}` : ""}</span>`
        : "";
      return `<li class="os-row" data-kind="${r.kind}" style="--os-color:${def.color};--os-w:${w}%">
        <canvas data-os-kind="${r.kind}" width="44" height="44"></canvas>
        <span class="os-name">${i === 0 ? "👑 " : ""}${def.name}</span>
        <b class="os-pts">${Math.floor(r.points).toLocaleString()}</b>
        <span class="os-hits">${t("os.hits", { n: r.hits.toLocaleString() })}</span>${money}
      </li>`;
    })
    .join("");
  return `<div class="obj-stats"><p class="os-title">${t("os.title")}</p><ul>${lines}</ul></div>`;
}

export class Screens {
  private overlay = $("overlay");
  private last = { score: -1, money: -1, combo: -1 };
  private tab: ShopTab = "shop";
  /** CR-016: スロット満杯で追加スキルを買うとき、入れ替え相手を選んでいる最中 */
  private replacing = false;
  /** CR-015: 宝石タブで選んでいる宝石袋の宝石 */
  private selGem: number | null = null;
  /** CR-031: ショップの絞り込み（ランの間だけ覚える） */
  private filter: ShopFilter = emptyFilter();
  private filterRun: RunState | null = null;
  /** ショップ表示中に画面サイズが変わったら盤面を合わせ直す */
  private refit: (() => void) | null = null;
  /** 言語を切り替えたとき、いま出している画面を作り直す */
  private redraw: (() => void) | null = null;
  private cardId: CharacterId | null = null;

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
    // オートスキル（CR-013）
    const as = $("btn-autoskill");
    as.classList.toggle("locked", !r.autoSkillOwned);
    as.classList.toggle("on", g.autoSkillActive);
    $("autoskill-state").textContent = !r.autoSkillOwned ? "🔒" : g.autoSkillOn ? "ON" : "OFF";
    this.tick();
  }

  /** 毎フレーム: スキルゲージと残り時間 */
  tick(): void {
    const g = this.game;
    const c = g.character;
    const btn = $("btn-skill");
    btn.style.setProperty("--char", c.color);
    // CR-019 / FNC-022: タッチ端末はたまり具合と「タップ！」を文字でも出す（キーボード端末は「名前 S」）
    let label = c.skillName;
    if (g.skillTime > 0) label = `${c.skillName} ${g.skillTime.toFixed(1)}s`;
    else if (g.touchUi)
      label = g.skillReady
        ? t("skill.tap", { name: c.skillName })
        : t("skill.charge", { name: c.skillName, p: Math.floor(g.skillCharge * 100) });
    $("skill-name").textContent = label;
    const tip = $("skill-tip");
    tip.textContent = t(g.touchUi ? "tip.touch" : "tip.key");
    tip.classList.toggle("hidden", !(g.skillReady && !skillTipSeen()));
    $("skill-fill").style.width = `${Math.round((g.skillTime > 0 ? 1 : g.skillCharge) * 100)}%`;
    btn.classList.toggle("ready", g.skillReady);
    btn.classList.toggle("active", g.skillTime > 0);
    // CR-016: スロットの追加スキル（アイコン＋Lv、空き枠は □）
    const subs = g.run.subSkills.map((x) => `${SUB_SKILLS[x.kind].icon}${x.level}`);
    for (let i = subs.length; i < g.run.skillSlots; i++) subs.push("□");
    const subTxt = subs.join(" ");
    const subEl = $("skill-subs");
    if (subEl.textContent !== subTxt) subEl.textContent = subTxt;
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
    this.cardId = id;
    el.innerHTML = `<b style="color:${c.color}">${c.name}</b>${t("charcard.rest", { title: c.title, passive: c.passive, skill: c.skillName, desc: c.skillDesc })}`;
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

  onResize(): void {
    this.refit?.();
  }

  /** みんなのランキング（タイトル・ゲームオーバー）。読み込みは非同期で、画面が変わっていたら捨てる */
  private rankingBox(): string {
    return `<div class="rank" id="rank-box"><h3>${t("rank.title")}</h3><div class="rank-body" id="rank-body">${t("rank.loading")}</div></div>`;
  }

  private async fillRanking(): Promise<void> {
    const body = document.getElementById("rank-body");
    const res = await fetchRanking(10);
    if (!body || document.getElementById("rank-body") !== body) return;
    body.textContent = "";
    if (!res) {
      body.textContent = t("rank.unavailable");
      return;
    }
    if (res.entries.length === 0) {
      body.textContent = t("rank.empty");
      return;
    }
    const ol = document.createElement("ol");
    res.entries.forEach((e, i) => {
      const li = document.createElement("li");
      if (e.userId === res.myId) li.className = "me";
      const pos = document.createElement("span");
      pos.className = "pos";
      pos.textContent = String(i + 1);
      const nm = document.createElement("span");
      nm.className = "nm";
      nm.textContent = e.userId === res.myId ? `${e.name} (${t("rank.you")})` : e.name;
      const sc = document.createElement("span");
      sc.className = "sc";
      sc.textContent = t("rank.row", { round: e.round, score: e.totalScore.toLocaleString() });
      li.append(pos, nm, sc);
      ol.appendChild(li);
    });
    body.appendChild(ol);
  }

  /** 言語が変わった: 静的な文言以外（HUD・キャラカード・出ている画面）を作り直す。盤面・進行は触らない */
  relocalize(): void {
    this.hud();
    if (this.cardId) this.charCard(this.cardId);
    this.redraw?.();
  }

  hide(): void {
    this.redraw = null;
    this.overlay.classList.remove("show", "shop-mode");
    this.overlay.style.top = "";
    this.overlay.innerHTML = "";
  }

  private show(html: string): HTMLElement {
    this.refit = null;
    this.overlay.classList.remove("shop-mode");
    this.overlay.style.top = "";
    this.overlay.innerHTML = `<div class="card">${html}</div>`;
    this.overlay.classList.add("show");
    return this.overlay;
  }

  title(onStart: () => void): void {
    this.redraw = () => this.title(onStart);
    const el = this.show(`
      <p>${t("title.tagline")}</p>
      <h1>DOPA PINBALL</h1>
      <p>${t("title.descHtml")}</p>
      <p style="font-size:12px">${t("title.limit", { round: TIME_LIMIT_FROM_ROUND, sec: TIME_LIMIT_SEC })}</p>
      ${bestLine()}
      <button class="btn" id="btn-start" type="button">START</button>
      <button class="btn sub" id="btn-ranking" type="button">${t("title.ranking")}</button>
      <a class="btn sub" id="btn-classic" href="./play/classic/index.html">${t("title.classic")}</a>
      ${this.rankingBox()}
    `);
    void this.fillRanking();
    el.querySelector("#btn-start")?.addEventListener("click", onStart);
    el.querySelector("#btn-ranking")?.addEventListener("click", () =>
      this.leaderboard(() => this.title(onStart)),
    );
  }

  /** CR-018 SCR-004 ランキング（この端末の記録・統計ごとの上位 10 件＋通算） */
  leaderboard(onBack: () => void, highlight?: RunRecord, tab: StatKey | "totals" = "round"): void {
    this.redraw = () => this.leaderboard(onBack, highlight, tab);
    const tabs = [...STATS.map((s) => [s.key, s.tab] as const), ["totals", t("lb.totals")] as const]
      .map(
        ([k, label]) =>
          `<button class="tab ${k === tab ? "on" : ""}" data-lb="${k}" type="button">${label}</button>`,
      )
      .join("");
    let body: string;
    if (tab === "totals") {
      const tot = loadTotals();
      body = `<table class="lb"><tbody>
        <tr><th>${t("lb.plays")}</th><td>${t("lb.playsVal", { n: tot.plays.toLocaleString() })}</td></tr>
        <tr><th>${t("lb.totalScore")}</th><td>${Math.floor(tot.totalScore).toLocaleString()}</td></tr>
        <tr><th>${t("lb.totalMoney")}</th><td class="money-txt">$${Math.floor(tot.moneyEarned).toLocaleString()}</td></tr>
        <tr><th>${t("lb.totalClone")}</th><td>${Math.floor(tot.cloneScore).toLocaleString()}</td></tr>
        <tr><th>${t("lb.totalTime")}</th><td>${formatSec(tot.playSec)}</td></tr>
      </tbody></table>`;
    } else {
      const def = STATS.find((s) => s.key === tab) ?? STATS[0];
      const rows = ranking(loadRuns(), def.key);
      body = rows.length
        ? `<table class="lb"><tbody>${rows
            .map((r, i) => {
              const c = CHARACTERS[r.character];
              const d = new Date(r.endedAt);
              const me = highlight && r.endedAt === highlight.endedAt ? "me" : "";
              return `<tr class="${me}"><td class="rk">${i < 3 ? ["🏆", "🥈", "🥉"][i] : i + 1}</td>
                <td class="val">${def.format(r[def.key])}</td>
                <td class="who" style="color:${c?.color ?? "#fff"}">${c?.name ?? r.character}</td>
                <td class="sub">R${r.round}・${d.getMonth() + 1}/${d.getDate()}</td></tr>`;
            })
            .join("")}</tbody></table>`
        : `<p class="sub">${t("lb.empty")}</p>`;
    }
    const el = this.show(`
      <h2>${t("lb.title")}</h2>
      <p class="sub" style="font-size:12px">${t("lb.sub", { version: t(`version.${VERSION}`) })}</p>
      <div class="tabs lb-tabs">${tabs}</div>
      ${body}
      <button class="btn sub" id="btn-lb-back" type="button">${t("lb.back")}</button>
    `);
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-lb]")) {
      b.addEventListener("click", () =>
        this.leaderboard(onBack, highlight, b.dataset.lb as StatKey | "totals"),
      );
    }
    el.querySelector("#btn-lb-back")?.addEventListener("click", onBack);
  }

  /** SCR-003 キャラ選択 */
  select(onPick: (id: CharacterId) => void): void {
    this.redraw = () => this.select(onPick);
    const cards = CHARACTER_IDS.map((id) => {
      const c = CHARACTERS[id];
      return `
        <button class="char-opt" type="button" data-char="${id}" style="--c:${c.color}">
          <canvas data-portrait="${id}" width="160" height="160"></canvas>
          <div class="nm">${c.name}</div>
          <div class="tt">${c.title}</div>
          <div class="ds">${t("select.desc", { passive: c.passive, skill: c.skillName, desc: c.skillDesc })}</div>
        </button>`;
    }).join("");
    const el = this.show(`<h2>${t("select.title")}</h2>${bestLine()}<div class="select-grid">${cards}</div>`);
    for (const cv of el.querySelectorAll<HTMLCanvasElement>("canvas[data-portrait]")) {
      const ctx = cv.getContext("2d");
      if (ctx) drawCat(ctx, CHARACTERS[cv.dataset.portrait as CharacterId].palette, "happy", 0.5, 0);
    }
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-char]")) {
      b.addEventListener("click", () => onPick(b.dataset.char as CharacterId));
    }
  }

  roundEnd(r: RoundResult, onNext: () => void, onRetry: () => void): void {
    this.redraw = () => this.roundEnd(r, onNext, onRetry);
    const run = this.game.run;
    if (r.cleared) {
      const warn =
        run.round + 1 === TIME_LIMIT_FROM_ROUND
          ? `<p class="bad"><b>${t("re.warnLimit", { sec: TIME_LIMIT_SEC })}</b></p>`
          : "";
      const el = this.show(`
        <h2 class="good">ROUND ${run.round} CLEAR!</h2>
        <div class="big-num">${r.score.toLocaleString()}</div>
        <p>${t("re.target", { n: r.target.toLocaleString() })}</p>
        <p>${t("re.bonusClear", { v: money(`+$${r.reward - r.interest - r.ballBonus}`) })}
         ${t("re.sep")}${t("re.bonusBalls", { v: money(`+$${r.ballBonus}`) })}
         ${t("re.sep")}${t("re.bonusInterest", { v: money(`+$${r.interest}`) })}</p>
        <p>${t("re.money", { v: money(`$${run.money.toLocaleString()}`) })}</p>
        ${warn}
        <button class="btn" id="btn-shop" type="button">${t("re.toShop")}</button>
      `);
      el.querySelector("#btn-shop")?.addEventListener("click", onNext);
    } else {
      const el = this.show(`
        <h2 class="bad">${r.timeUp ? "TIME UP" : "GAME OVER"}</h2>
        <p>${t(r.timeUp ? "re.timeUpAt" : "re.dieAt", { n: run.round })}</p>
        <div class="big-num">${t("re.reached", { n: run.round })}</div>
        ${r.newRecord ? `<p class="best">${t("re.newBest")}</p>` : bestLine()}
        <p>${t("re.score", { s: r.score.toLocaleString(), t: r.target.toLocaleString() })}</p>
        ${statsBlock(r)}
        ${objectBlock(run)}
        <button class="btn" id="btn-retry" type="button">${t("re.retry")}</button>
        <button class="btn sub" id="btn-ranking" type="button">${t("re.viewRanking")}</button>
        ${this.rankingBox()}
      `);
      // 新記録は送信が終わってから読む（自分の順位が反映される）
      window.setTimeout(() => void this.fillRanking(), r.newRecord ? 900 : 0);
      for (const c of el.querySelectorAll<HTMLCanvasElement>("canvas[data-os-kind]")) {
        const ctx = c.getContext("2d");
        if (!ctx) continue;
        const kind = c.dataset.osKind as ObjectKind;
        // 一番大きいバンパー（半径 22）でも 44px に収まるよう縮める
        ctx.scale(0.8, 0.8);
        drawObject(ctx, kind, 1, 27.5, 27.5, 0, 0);
      }
      el.querySelector("#btn-retry")?.addEventListener("click", onRetry);
      el.querySelector("#btn-ranking")?.addEventListener("click", () =>
        this.leaderboard(() => this.roundEnd(r, onNext, onRetry), r.record),
      );
    }
  }

  /** CR-027 / CR-029: ショップのキーボードショートカットに使うキーか */
  isShopKey(code: string): boolean {
    return code === "KeyR" || code === "KeyQ" || code === "KeyE" || /^(Digit|Numpad)[1-4]$/.test(code);
  }

  /**
   * CR-027: R キーでリロール / CR-029: 1〜4 でタブへ直接・Q / E で左右のタブへ（端で折り返す）。
   * どれも画面のボタンを押したのと同じ処理を通す（押せないボタン・今のタブなら何もしない）
   */
  shopShortcut(code: string): void {
    let target: HTMLButtonElement | null = null;
    if (code === "KeyR") {
      target = this.overlay.querySelector<HTMLButtonElement>("#btn-reroll");
    } else {
      const i = SHOP_TABS.indexOf(this.tab);
      const n = SHOP_TABS.length;
      const next =
        code === "KeyQ"
          ? SHOP_TABS[(i + n - 1) % n]
          : code === "KeyE"
            ? SHOP_TABS[(i + 1) % n]
            : SHOP_TABS[Number(code.slice(-1)) - 1];
      if (!next || next === this.tab) return;
      target = this.overlay.querySelector<HTMLButtonElement>(`[data-tab='${next}']`);
    }
    if (target && !target.disabled) target.click();
  }

  shop(onDone: () => void): void {
    this.redraw = () => this.shop(onDone);
    const g = this.game;
    const run = g.run;
    if (this.filterRun !== run) {
      this.filterRun = run;
      this.filter = emptyFilter();
    }
    const tabs = `
      <div class="tabs">
        <button class="tab ${this.tab === "shop" ? "on" : ""}" data-tab="shop" type="button" title="${t("tabtip.shop")}"><kbd class="key-only tab-key">1</kbd>${t("tab.shop")}</button>
        <button class="tab ${this.tab === "facility" ? "on" : ""}" data-tab="facility" type="button" title="${t("tabtip.facility")}"><kbd class="key-only tab-key">2</kbd>${t("tab.facility")}</button>
        <button class="tab ${this.tab === "gem" ? "on" : ""}" data-tab="gem" type="button" title="${t("tabtip.gem")}"><kbd class="key-only tab-key">3</kbd>${t("tab.gem")}${run.gems.length ? `<span class="tab-n">${run.gems.length}</span>` : ""}</button>
        <button class="tab ${this.tab === "skill" ? "on" : ""}" data-tab="skill" type="button" title="${t("tabtip.skill")}"><kbd class="key-only tab-key">4</kbd>${t("tab.skill")}</button>
      </div>`;
    const body =
      this.tab === "shop"
        ? this.shopTab()
        : this.tab === "facility"
          ? this.facilityTab()
          : this.tab === "gem"
            ? this.gemTab()
            : this.skillTab();
    const nextLimit =
      run.round + 1 >= TIME_LIMIT_FROM_ROUND ? t("shop.limitHtml", { sec: TIME_LIMIT_SEC }) : "";
    // CR-024: リロールはどのタブでも 1 段目の右端（同じ場所）
    const rCost = rerollCost(run.shop.rerolls);
    // CR-028: 購入・宝石の付け外しなどで作り直しても、同じタブならスクロール位置を保つ
    const scrollers = [".shop-body", ".gem-holders", ".tab-facility > .owned"];
    const sameTab = this.overlay.querySelector(`.shop-body.tab-${this.tab}`) !== null;
    const kept = sameTab
      ? scrollers.map((s) => this.overlay.querySelector<HTMLElement>(s)?.scrollTop ?? 0)
      : [];
    // CR-031: 札の列の横スクロールも保つ
    const keptLeft = new Map<string, number>();
    if (sameTab) {
      for (const r of this.overlay.querySelectorAll<HTMLElement>(".filter-row[data-row]")) {
        keptLeft.set(r.dataset.row ?? "", r.scrollLeft);
      }
    }
    const el = this.show(`
      <div class="shop-title"><h2>SHOP</h2>
        <p class="shop-sub">${t("shop.subHtml", { r: run.round + 1, target: targetScore(run.round + 1).toLocaleString(), limit: nextLimit })}</p>
        <button class="btn reroll-top" id="btn-reroll" type="button" title="${t("shop.rerollTip")}" ${run.money < rCost ? "disabled" : ""}><span>${t("shop.reroll")}</span><b>$${rCost}</b><kbd class="key-only">R</kbd></button></div>
      <div class="shop-head">
        ${tabs}
        <div class="wallet"><small>${t("shop.wallet")}</small><span class="money-txt" id="shop-money">$${run.money.toLocaleString()}</span></div>
      </div>
      <div class="shop-body tab-${this.tab}">${body}</div>
    `);
    el.querySelector(".card")?.classList.add("shop-card");
    // ショップ中は使わないスキル・AUTO ボタンの段まで板を広げ、盤面を大きく映す（CR-012）
    this.overlay.classList.add("shop-mode");
    const lift = $("board").getBoundingClientRect().top - $("actions").getBoundingClientRect().top;
    this.overlay.style.top = `${-Math.max(0, Math.round(lift))}px`;
    scrollers.forEach((s, i) => {
      const box = el.querySelector<HTMLElement>(s);
      if (box && kept[i]) box.scrollTop = kept[i];
    });
    for (const r of el.querySelectorAll<HTMLElement>(".filter-row[data-row]")) {
      const left = keptLeft.get(r.dataset.row ?? "");
      if (left) r.scrollLeft = left;
    }
    // CR-031: 絞り込みの札
    const refilter = (change: (f: ShopFilter) => void) => {
      change(this.filter);
      sound.play("peg");
      this.shop(onDone);
    };
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-fkind]")) {
      b.addEventListener("click", () =>
        refilter((f) => {
          const k = (b.dataset.fkind || null) as ObjectKind | null;
          f.kind = k && f.kind === k ? null : k;
        }),
      );
    }
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-fgem]")) {
      b.addEventListener("click", () =>
        refilter((f) => {
          const k = (b.dataset.fgem || null) as GemKind | null;
          f.gem = k && f.gem === k ? null : k;
        }),
      );
    }
    el.querySelector("[data-ffree]")?.addEventListener("click", () =>
      refilter((f) => {
        f.free = !f.free;
      }),
    );
    el.querySelector("[data-fcanup]")?.addEventListener("click", () =>
      refilter((f) => {
        f.canUp = !f.canUp;
      }),
    );
    el.querySelector("[data-fclear]")?.addEventListener("click", () =>
      refilter((f) => {
        f.kind = null;
        f.free = false;
      }),
    );
    for (const t of el.querySelectorAll<HTMLButtonElement>("[data-tab]")) {
      t.addEventListener("click", () => {
        this.tab = t.dataset.tab as ShopTab;
        this.shop(onDone);
      });
    }
    el.querySelector("#btn-next")?.addEventListener("click", () => {
      this.tab = "shop";
      this.replacing = false;
      this.selGem = null;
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
    // 商品
    for (const c of el.querySelectorAll<HTMLCanvasElement>("canvas[data-kind]")) {
      const ctx = c.getContext("2d");
      if (!ctx) continue;
      // CR-015: ソケットが下にはみ出さないよう少し縮めて描く
      ctx.scale(1.5, 1.5);
      const n = Number(c.dataset.sockets ?? 0);
      const lv = Number(c.dataset.level ?? 1);
      const obj = c.dataset.obj ? run.objects.find((o) => o.id === Number(c.dataset.obj)) : undefined;
      const sockets = obj?.sockets ?? Array.from({ length: n }, () => null);
      drawObject(ctx, c.dataset.kind as ObjectKind, lv, 26.7, 24, 0, 0, sockets);
    }
    // CR-015: 宝石アイコン
    for (const c of el.querySelectorAll<HTMLCanvasElement>("canvas[data-gem]")) {
      const ctx = c.getContext("2d");
      if (!ctx) continue;
      ctx.scale(2, 2);
      const half = c.width / 4;
      drawGem(ctx, c.dataset.gem as GemKind, Number(c.dataset.rank) as GemRank, half, half, half - 4);
    }
    el.querySelector("#btn-gem-buy")?.addEventListener("click", () => {
      const res = buyGem(run);
      if (res.ok) {
        const got = run.gems[run.gems.length - 1];
        this.selGem = got.id;
        g.say(got.rank >= 3 ? "wow" : "happy", t("gem.got", { name: gemName(got) }));
      }
      act(res);
    });
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-bag]")) {
      b.addEventListener("click", () => {
        const id = Number(b.dataset.bag);
        this.selGem = this.selGem === id ? null : id;
        sound.play("peg");
        this.shop(onDone);
      });
    }
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-socket]")) {
      b.addEventListener("click", () => {
        const [objId, idx] = (b.dataset.socket ?? "").split(":").map(Number);
        const o = run.objects.find((x) => x.id === objId);
        const cur = o?.sockets?.[idx];
        if (cur) {
          act(unsocketGem(run, objId, idx));
        } else if (this.selGem !== null) {
          const res = socketGem(run, this.selGem, objId);
          if (res.ok) this.selGem = null;
          act(res);
        } else {
          sound.play("deny");
          this.toast(t("gem.pickFirst"));
        }
      });
    }
    el.querySelector("#btn-gem-sell")?.addEventListener("click", () => {
      if (this.selGem === null) return;
      const res = sellGem(run, this.selGem);
      if (res.ok) this.selGem = null;
      act(res);
    });
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-buy]")) {
      b.addEventListener("click", () => {
        const kind = run.shop.items[Number(b.dataset.buy)]?.kind;
        const res = buyItem(run, Number(b.dataset.buy));
        act(res, () => {
          if (kind) g.onBought(kind);
        });
      });
    }
    el.querySelector("#btn-reroll")?.addEventListener("click", () => act(reroll(run, g.rng)));
    el.querySelector("#btn-ball")?.addEventListener("click", () => act(buyExtraBall(run)));
    // 施設タブ
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-fac]")) {
      b.addEventListener("click", () => act(buyFacility(run, b.dataset.fac as FacilityKind)));
    }
    // CR-030 オーバードライブ
    el.querySelector("#btn-odbuy")?.addEventListener("click", () => act(buyOverdrive(run)));
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-od]")) {
      b.addEventListener("click", () => {
        setOverdrive(run, run.overdrive.active + (b.dataset.od === "up" ? 1 : -1));
        this.shop(onDone);
      });
    }
    // CR-016 スキルスロット
    el.querySelector("#btn-skillbuy")?.addEventListener("click", () => {
      if (run.subSkills.length >= run.skillSlots) {
        this.replacing = !this.replacing;
        this.shop(onDone);
        return;
      }
      act(buySubSkill(run), () => g.onSkillLearned(false));
    });
    for (const b of el.querySelectorAll<HTMLButtonElement>("[data-subskill]")) {
      b.addEventListener("click", () => {
        const i = Number(b.dataset.subskill);
        if (this.replacing) {
          this.replacing = false;
          act(buySubSkill(run, i), () => g.onSkillLearned(true));
        } else act(upgradeSubSkill(run, i));
      });
    }
    el.querySelector("#btn-skillslot")?.addEventListener("click", () => act(buySkillSlot(run)));
    el.querySelector("#btn-autobuy")?.addEventListener("click", () =>
      act(buyAutoFlipper(run), () => {
        g.autoOn = true;
        this.hud();
      }),
    );
    el.querySelector("#btn-autoskillbuy")?.addEventListener("click", () =>
      act(buyAutoSkill(run), () => {
        g.autoSkillOn = true;
        this.hud();
      }),
    );
    // 盤面エディタ（CR-008: タップで強化・長押しで連続強化・ドラッグで付け替え）
    const cv = el.querySelector<HTMLCanvasElement>("#editor");
    const box = el.querySelector<HTMLElement>("#editor-box");
    if (cv && box) this.mountEditor(cv, box);
  }

  private mountEditor(cv: HTMLCanvasElement, box: HTMLElement): void {
    const g = this.game;
    const run = g.run;
    const info = $("obj-info");
    let streak = 0;
    let streakAt = 0;
    const editor = new PlacementEditor(cv, run, {
      upgrade: (o) => {
        const res = upgradeObject(run, o.id);
        if (res.ok) {
          const now = performance.now();
          streak = now - streakAt < 1200 ? streak + 1 : 0;
          streakAt = now;
          sound.play("levelup", streak);
          this.refreshShopMoney();
        } else {
          sound.play("deny");
        }
        return res;
      },
      moved: () => {
        sound.play("peg");
        g.syncColliders();
      },
      sell: (o) => {
        const got = sellValue(o);
        if (!sellObject(run, o.id).ok) {
          sound.play("deny");
          return null;
        }
        sound.play("coin");
        g.syncColliders();
        this.refreshShopMoney();
        return got;
      },
      select: (o) => {
        info.innerHTML = o ? this.objInfo(o) : hint();
      },
    });
    // CR-031: 絞り込みに合わない物は薄く描く
    editor.dimmed = (o) => !matchUpgrade(run, o, this.filter);
    // 1 画面に収まる大きさに盤面を合わせる（スクロールさせない）。
    // CR-024: 枠はどのタブでも画面の高さいっぱいに固定。盤面の箱（#editor-box）が残りの高さを受け持つので、その大きさに合わせる
    const fit = () => {
      if (!cv.isConnected) return;
      const maxH = Math.max(160, box.clientHeight);
      editor.fit(box.clientWidth, maxH);
      cv.dataset.maxh = String(maxH);
    };
    fit();
    this.refit = fit;
    // おまかせ強化: 安い順に、お金が尽きるまで演出付きで強化する
    const auto = $("btn-auto-up") as HTMLButtonElement;
    auto.addEventListener("click", () => {
      auto.disabled = true;
      const stepUp = () => {
        if (!cv.isConnected) return;
        const next = cheapestUpgrade(run, this.autoOnly());
        if (!next) {
          this.refreshShopMoney();
          return;
        }
        editor.tryUpgrade(next);
        window.setTimeout(stepUp, 70);
      };
      stepUp();
    });
    this.refreshShopMoney();
  }

  /** CR-031: おまかせ強化の対象（種類で絞り込み中ならその種類だけ） */
  private autoOnly(): ((o: ObjectInstance) => boolean) | undefined {
    const kind = effectiveKind(this.filter.kind, objectKindCounts(this.game.run.objects));
    return kind ? (o) => o.kind === kind : undefined;
  }

  private objInfo(o: ObjectInstance): string {
    const run = this.game.run;
    const def = CATALOG[o.kind];
    const where = o.slot === STORAGE ? `<span class="tag-store">${t("oi.storage")}</span>` : "";
    const head = `<b class="oi-name">${def.name}</b> <span class="lv">Lv${o.level}</span>${where}`;
    // CR-014: 売却額（売却箱へドラッグで売れる）
    const gems = o.sockets?.length
      ? ` <span class="gem-line">${o.sockets.map((g) => (g ? `<b style="color:${GEMS[g.gem].color}">${GEMS[g.gem].name}${diamonds(g.rank)}</b>` : "○")).join(" ")}</span>`
      : "";
    const sell = `${gems}<span class="oi-sell">${t("oi.sell", { v: `$${sellValue(o).toLocaleString()}` })}</span>`;
    if (o.level >= MAX_LEVEL)
      return `<div class="oi-top">${head}<span class="oi-cost max">MAX</span></div><div class="oi-row"><div class="oi-eff">${def.describe(o.level)}</div>${sell}</div>`;
    const cost = objectUpgradeCost(run, o);
    const cls = run.money >= cost ? "ok" : "ng";
    return `<div class="oi-top">${head}<span class="oi-cost ${cls}">${t("oi.upgrade", { v: `$${cost.toLocaleString()}` })}</span></div><div class="oi-row"><div class="oi-eff">${diffDescribe(def.describe(o.level), def.describe(o.level + 1))}</div>${sell}</div>`;
  }

  /** 強化で所持金が変わったとき、ショップ全体を作り直さずに表示だけ更新する */
  private refreshShopMoney(): void {
    const run = this.game.run;
    const m = document.getElementById("shop-money");
    if (m) {
      // CR-025: ショップでは数字を跳ねさせない（bump なし）
      m.textContent = `$${run.money.toLocaleString()}`;
    }
    run.shop.items.forEach((it, i) => {
      const b = this.overlay.querySelector<HTMLButtonElement>(`[data-buy='${i}']`);
      if (b) b.disabled = it.sold || run.money < itemPrice(run, it);
    });
    const rr = this.overlay.querySelector<HTMLButtonElement>("#btn-reroll");
    if (rr) rr.disabled = run.money < rerollCost(run.shop.rerolls);
    const bb = this.overlay.querySelector<HTMLButtonElement>("#btn-ball");
    if (bb) bb.disabled = run.money < extraBallPrice(run);
    const au = this.overlay.querySelector<HTMLButtonElement>("#btn-auto-up");
    if (au) au.disabled = !cheapestUpgrade(run, this.autoOnly());
    this.hud();
  }

  private shopTab(): string {
    const run = this.game.run;
    const items = run.shop.items
      .map((it, i) => {
        const p = itemPrice(run, it);
        const n = it.sockets ?? 0;
        const rank = rankOf(it.kind, n);
        const rk = OBJ_RANKS[rank];
        const legend = rank === "legend" ? " legend" : "";
        return `
        <div class="item ${it.sold ? "sold" : ""}${legend}" style="border-color:${rk.color}" title="${rk.name} ${CATALOG[it.kind].describe(1)}">
          <div class="item-head"><canvas data-kind="${it.kind}" data-sockets="${n}" width="80" height="80"></canvas>
          <div class="name ${CATALOG[it.kind].name.length > 5 ? "long" : ""}">${wrapName(CATALOG[it.kind].name)}</div></div>
          <div class="item-tags"><span class="rank-tag" style="background:${rk.color}">${rk.name}</span>${n ? `<span class="sock-tag" style="color:${rk.color}" title="${t("shop.socketTip", { n })}">●×${n}</span>` : ""}</div>
          <div class="desc">${CATALOG[it.kind].describe(1)}</div>
          <button class="btn price" data-buy="${i}" type="button" ${it.sold || run.money < p ? "disabled" : ""}>
            ${it.sold ? "SOLD" : `$${p}`}
          </button>
        </div>`;
      })
      .join("");
    const ballCost = extraBallPrice(run);
    const counts = objectKindCounts(run.objects);
    const kind = effectiveKind(this.filter.kind, counts);
    const autoLabel = kind
      ? `<span>${t("tool.autoKind")}</span><b class="auto-kind">${CATALOG[kind].name}</b>`
      : `<span>${t("tool.autoA")}</span><b>${t("tool.autoB")}</b>`;
    return `
      <div class="shop-grid">${items}</div>
      <div class="shop-tools">
        <button class="btn sub tool" id="btn-ball" type="button" ${run.money < ballCost ? "disabled" : ""}><span>${t("tool.ball")}</span><b>$${ballCost}</b></button>
        <button class="btn sub up tool" id="btn-auto-up" type="button">${autoLabel}</button>
        <button class="btn next" id="btn-next" type="button">${t("shop.next")}</button>
      </div>
      ${this.kindChips("up", counts, kind, `<button class="chip toggle ${this.filter.canUp ? "on" : ""}" data-fcanup type="button" title="${t("filter.canUpTip")}">${t("filter.canUp")}</button>`)}
      <div id="editor-box"><canvas id="editor"></canvas></div>
      <div id="obj-info" class="obj-info">${hint()}</div>`;
  }

  /** CR-030 / FNC-009: オーバードライブ（自己責任）。ボール上限アップ Lv5 のあとに出る。−／＋で使う段階を下げ・上げ（無料） */
  private overdriveRow(): string {
    const run = this.game.run;
    if (run.facilities.ballcap < FACILITY_MAX_LEVEL) return "";
    const { owned, active } = run.overdrive;
    const max = owned >= OVERDRIVE_MAX_LEVEL;
    const cost = overdrivePrice(run);
    const pips = `<span class="pips">${"●".repeat(owned)}<i>${"●".repeat(OVERDRIVE_MAX_LEVEL - owned)}</i></span>`;
    const cap = ballCapWith(run.facilities.ballcap, active);
    const top = ballCapWith(FACILITY_MAX_LEVEL, OVERDRIVE_MAX_LEVEL);
    const now =
      owned === 0
        ? `<span class="tag-new">${t("od.locked")}</span> ${t("od.lockedDescHtml", { top })}`
        : t("od.nowHtml", { active, owned, cap });
    const stepper =
      owned > 0
        ? `<span class="od-step">
            <button class="btn sub od-btn" data-od="down" type="button" title="${t("od.down")}" ${active <= 0 ? "disabled" : ""}>−</button>
            <button class="btn sub od-btn" data-od="up" type="button" title="${t("od.up")}" ${active >= owned ? "disabled" : ""}>＋</button>
          </span>`
        : "";
    return `
      <div class="owned-row od-row">
        <span class="dot" style="background:#ef4444"></span>
        <span class="grow"><b>${t("od.name")}</b> ${pips} <span class="lv">${owned > 0 ? `Lv${owned}` : ""}</span><br>
          <small>${now}</small><br>
          <small class="od-warn">${t("od.warn")}</small></span>
        ${stepper}
        <button class="btn price ${max ? "done" : ""}" id="btn-odbuy" type="button" ${max || run.money < cost ? "disabled" : ""}>
          ${max ? "MAX" : `<span>${owned > 0 ? t("btn.upgrade") : t("btn.unlock")}</span><b>$${cost.toLocaleString()}</b>`}
        </button>
      </div>`;
  }

  private facilityTab(): string {
    const run = this.game.run;
    const rows = FACILITY_KINDS.map((k) => {
      const def = FACILITIES[k];
      const lv = run.facilities[k];
      const max = lv >= FACILITY_MAX_LEVEL;
      const cost = facilityPrice(run, k);
      const pips = `<span class="pips">${"●".repeat(lv)}<i>${"●".repeat(FACILITY_MAX_LEVEL - lv)}</i></span>`;
      const eff =
        lv === 0
          ? `<span class="tag-new">${t("fac.new")}</span> ${def.describe(1)}`
          : max
            ? def.describe(lv)
            : diffDescribe(def.describe(lv), def.describe(lv + 1));
      return `
        <div class="owned-row">
          <span class="dot" style="background:${def.color}"></span>
          <span class="grow"><b>${def.name}</b> ${pips} <span class="lv">${lv > 0 ? `Lv${lv}` : ""}</span><br>
            <small>${eff}</small></span>
          <button class="btn price ${max ? "done" : ""}" data-fac="${k}" type="button" ${max || run.money < cost ? "disabled" : ""}>
            ${max ? "MAX" : `<span>${lv > 0 ? t("btn.upgrade") : t("btn.build")}</span><b>$${cost.toLocaleString()}</b>`}
          </button>
        </div>`;
    }).join("");
    const ap = autoFlipperPrice(run);
    const od = this.overdriveRow();
    const auto = `
      <div class="owned-row">
        <span class="dot" style="background:#67e8f9"></span>
        <span class="grow"><b>${t("auto.flipper.name")}</b><br>
          <small>${t("auto.flipper.desc")}</small></span>
        <button class="btn price ${run.autoFlipperOwned ? "done" : ""}" id="btn-autobuy" type="button" ${run.autoFlipperOwned || run.money < ap ? "disabled" : ""}>
          ${run.autoFlipperOwned ? t("btn.unlocked") : `<span>${t("btn.unlock")}</span><b>$${ap}</b>`}
        </button>
      </div>`;
    const sp = autoSkillPrice(run);
    const autoSkill = `
      <div class="owned-row">
        <span class="dot" style="background:${this.game.character.color}"></span>
        <span class="grow"><b>${t("auto.skill.name")}</b><br>
          <small>${t("auto.skill.desc")}</small></span>
        <button class="btn price ${run.autoSkillOwned ? "done" : ""}" id="btn-autoskillbuy" type="button" ${run.autoSkillOwned || run.money < sp ? "disabled" : ""}>
          ${run.autoSkillOwned ? t("btn.unlocked") : `<span>${t("btn.unlock")}</span><b>$${sp}</b>`}
        </button>
      </div>`;
    return `<div class="sec-label"><b>${t("fac.labelB")}</b>${t("fac.labelRest")}</div>
      <div class="owned">${rows}${od}${auto}${autoSkill}</div>
      <div class="shop-foot"><span></span><button class="btn" id="btn-next" type="button">${t("shop.nextRound")}</button></div>`;
  }

  /** CR-016 / FNC-016: 追加スキルの購入・スロット（タップで強化 / 入れ替え）・枠の追加 */
  private skillTab(): string {
    const run = this.game.run;
    const offer = run.shop.skillOffer;
    const full = run.subSkills.length >= run.skillSlots;
    let offerRow = `<small style="color:var(--muted)">${t("skill.none")}</small>`;
    if (offer) {
      const d = SUB_SKILLS[offer];
      const cost = subSkillPrice(run, offer);
      const label = this.replacing
        ? t("skill.cancel")
        : `<span>${full ? t("skill.swap") : t("skill.buy")}</span><b>$${cost}</b>`;
      offerRow = `
        <span class="dot" style="background:${d.color}"></span>
        <span class="grow"><b>${d.icon} ${d.name}</b> <span class="lv">NEW</span><br>
          <small style="color:var(--muted)">Lv1: ${d.describe(1)}</small></span>
        <button class="btn ${this.replacing ? "sub" : "price"}" id="btn-skillbuy" type="button" ${!this.replacing && run.money < cost ? "disabled" : ""}>${label}</button>`;
    }
    const slots: string[] = run.subSkills.map((sk, i) => {
      const d = SUB_SKILLS[sk.kind];
      const max = sk.level >= SUB_SKILL_MAX_LEVEL;
      const cost = subSkillUpgradeCost(run, sk);
      const next = max ? "" : ` → ${d.describe(sk.level + 1)}`;
      const btn = this.replacing
        ? t("skill.swapHereHtml")
        : max
          ? "MAX"
          : `<span>${t("btn.upgrade")}</span><b>$${cost.toLocaleString()}</b>`;
      const off = !this.replacing && (max || run.money < cost);
      return `
        <div class="owned-row skill-slot${this.replacing ? " replacing" : ""}">
          <span class="dot" style="background:${d.color}"></span>
          <span class="grow"><b>${d.icon} ${d.name}</b> <span class="lv">Lv${sk.level}</span><br>
            <small style="color:var(--muted)">${d.describe(sk.level)}${next}</small></span>
          <button class="btn price ${max && !this.replacing ? "done" : ""}" data-subskill="${i}" type="button" ${off ? "disabled" : ""}>${btn}</button>
        </div>`;
    });
    for (let i = run.subSkills.length; i < run.skillSlots; i++)
      slots.push(
        `<div class="owned-row skill-slot empty"><span class="grow"><small>${t("skill.empty")}</small></span></div>`,
      );
    const sp = skillSlotPrice(run);
    const slotBtn =
      sp === null
        ? ""
        : `<button class="btn price" id="btn-skillslot" type="button" ${run.money < sp ? "disabled" : ""}><span>${t("skill.addSlot")}</span><b>$${sp}</b></button>`;
    const c = this.game.character;
    return `
      <div class="sec-label skill-label"><b>${t("skill.label", { n: run.subSkills.length, max: run.skillSlots })}</b>${this.replacing ? t("skill.pickReplace") : t("skill.withMain", { skill: c.skillName })}</div>
      <div class="owned" style="max-height:none">
        <div class="owned-row skill-offer">${offerRow}</div>
        ${slots.join("")}
      </div>
      <div class="shop-foot">${slotBtn || "<span></span>"}<button class="btn" id="btn-next" type="button">${t("shop.nextRound")}</button></div>`;
  }

  /** CR-031: オブジェクトの種類の札の列（「全部」＋持っている種類）＋右端のオン/オフ */
  private kindChips(
    row: string,
    counts: readonly { kind: ObjectKind; n: number }[],
    on: ObjectKind | null,
    toggle: string,
  ): string {
    const chips = counts
      .map(
        (c) =>
          `<button class="chip ${on === c.kind ? "on" : ""}" data-fkind="${c.kind}" type="button"><i class="chip-dot" style="background:${CATALOG[c.kind].color}"></i>${CATALOG[c.kind].name} ${c.n}</button>`,
      )
      .join("");
    return `<div class="filter-row" data-row="${row}"><button class="chip ${on ? "" : "on"}" data-fkind="" type="button">${t("filter.all")}</button>${chips}<span class="chip-gap"></span>${toggle}</div>`;
  }

  /** CR-015 / FNC-015: 宝石タブ（宝石枠・ソケット付きオブジェクト・宝石袋） */
  private gemTab(): string {
    const run = this.game.run;
    const sg = run.shop.gem;
    let offer = "";
    if (sg) {
      const p = shopGemPrice(run);
      offer = `
      <div class="owned-row gem-offer ${sg.sold ? "sold" : ""}">
        <canvas data-gem="${sg.gem}" data-rank="${sg.rank}" width="72" height="72" class="gem-ic"></canvas>
        <span class="grow"><b style="color:${GEMS[sg.gem].color}">${gemName(sg)}</b> <span class="rank">${diamonds(sg.rank)}</span><br>
          <small style="color:var(--muted)">${describeGem(sg)}${t("gem.redraw")}</small></span>
        <button class="btn sub" id="btn-gem-buy" type="button" ${sg.sold || run.money < p ? "disabled" : ""}>${sg.sold ? "SOLD" : `$${p}`}</button>
      </div>`;
    }
    const holders = run.objects.filter((o) => o.sockets?.length);
    const sel = run.gems.find((g) => g.id === this.selGem) ?? null;
    // CR-031: 種類・空きありで絞る
    const counts = objectKindCounts(holders);
    const shown = filterHolders(run.objects, this.filter);
    const objChips = holders.length
      ? this.kindChips(
          "gem",
          counts,
          effectiveKind(this.filter.kind, counts),
          `<button class="chip toggle ${this.filter.free ? "on" : ""}" data-ffree type="button" title="${t("filter.freeTip")}">${t("filter.free")}</button>`,
        )
      : "";
    const rows = !holders.length
      ? `<p class="hint">${t("gem.noHolders")}</p>`
      : !shown.length
        ? `<p class="hint">${t("gem.noMatch")} <button class="chip" data-fclear type="button">${t("filter.reset")}</button></p>`
        : shown
            .map((o) => {
              const rk = OBJ_RANKS[rankOf(o.kind, o.sockets?.length ?? 0)];
              const slots = (o.sockets ?? [])
                .map((g, i) => {
                  const label = g
                    ? `<canvas data-gem="${g.gem}" data-rank="${g.rank}" width="48" height="48"></canvas>`
                    : `<span class="empty">${sel ? "＋" : "○"}</span>`;
                  const tip = g
                    ? t("gem.tipFull", { name: gemName(g), desc: describeGem(g) })
                    : t("gem.tipEmpty");
                  return `<button class="socket ${g ? "full" : sel ? "ready" : ""}" data-socket="${o.id}:${i}" type="button" title="${tip}">${label}</button>`;
                })
                .join("");
              const where = o.slot === STORAGE ? `<span class="tag-store">${t("oi.storage")}</span>` : "";
              const dim = sel && !hasFreeSocket(o) ? " dim" : "";
              return `
            <div class="owned-row${dim}" data-holder="${o.kind}" style="border-color:${rk.color}">
              <canvas data-kind="${o.kind}" data-level="${o.level}" data-obj="${o.id}" width="80" height="80" class="obj-ic"></canvas>
              <span class="grow"><b>${CATALOG[o.kind].name}</b> <span class="lv">Lv${o.level}</span>${where}<br>
                <small style="color:${rk.color}">${rk.name}</small></span>
              <span class="sockets-row">${slots}</span>
            </div>`;
            })
            .join("");
    const gCounts = gemKindCounts(run.gems);
    const gKind = effectiveKind(this.filter.gem, gCounts);
    const gemChips = run.gems.length
      ? `<div class="filter-row" data-row="bag">
          <button class="chip ${gKind ? "" : "on"}" data-fgem="" type="button">${t("filter.all")}</button>
          ${gCounts.map((c) => `<button class="chip ${gKind === c.kind ? "on" : ""}" data-fgem="${c.kind}" type="button"><i class="chip-dot" style="background:${GEMS[c.kind].color}"></i>${GEMS[c.kind].name} ${c.n}</button>`).join("")}
        </div>`
      : "";
    const bag = run.gems.length
      ? filterBag(run.gems, this.filter)
          .map(
            (g: GemInstance) =>
              `<button class="bag-gem ${g.id === this.selGem ? "on" : ""}" data-bag="${g.id}" type="button" title="${gemName(g)}">
                <canvas data-gem="${g.gem}" data-rank="${g.rank}" width="56" height="56"></canvas>
                <span class="rank">${diamonds(g.rank)}</span></button>`,
          )
          .join("")
      : `<span class="hint">${t("gem.bagEmpty")}</span>`;
    const canPut = holders.some((o) => o.sockets?.includes(null));
    const legend = ([1, 2, 3, 4] as GemRank[]).map((r) => `${diamonds(r)}${RANKS[r].name}`).join(" ");
    const info = sel
      ? `<div class="obj-info gem-info"><span class="gi-txt"><b style="color:${GEMS[sel.gem].color}">${gemName(sel)}</b> ${describeGem(sel)}
          → ${canPut ? t("gem.canPut") : t("gem.cannotPut")}</span>
          <button class="btn sub" id="btn-gem-sell" type="button">${t("gem.sell", { v: `$${gemSellValue(sel)}` })}</button></div>`
      : `<div class="obj-info gem-info">${t("gem.helpHtml", { legend })}</div>`;
    return `
      ${offer}
      ${objChips}
      <div class="owned gem-holders" style="max-height:none">${rows}</div>
      ${gemChips}
      <div class="gem-bag">${bag}</div>
      ${info}
      <div class="shop-foot"><span></span><button class="btn" id="btn-next" type="button">${t("shop.nextRound")}</button></div>`;
  }

  private toast(msg: string): void {
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    this.overlay.appendChild(t);
    setTimeout(() => t.remove(), 1200);
  }
}
