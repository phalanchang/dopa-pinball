import { sound } from "./audio/audio";
import { CHARACTERS, type CharacterId } from "./game/characters";
import { Game } from "./game/game";
import { KEY as BEST_KEY } from "./game/records";
import { RUNS_KEY, TOTALS_KEY } from "./game/stats";
import { SLOTS } from "./game/table";
import { KEY as TIP_KEY } from "./game/tips";
import { installText, t } from "./i18n";
import { en, ja } from "./messages";
import { installRanking, submitRank } from "./ranking";
import { Renderer } from "./render/renderer";
import { initPalcade } from "./standalone";
import { initStorage } from "./storage";
import { Mascot, loadHeroine } from "./ui/mascot";
import { Screens } from "./ui/screens";

// ---- Palcade: 起動・言語・保存 ----
// CR-032: Palcade の外（Pages・本番 Workers・開発サーバー）では代わり（src/standalone.ts）で動く
const SAVE_KEYS = [BEST_KEY, RUNS_KEY, TOTALS_KEY, TIP_KEY];
const { api: palcade, host: palcadeHost } = await initPalcade(SAVE_KEYS);
const text = await palcade.i18n.create({ messages: { ja, en } });
installText(text);
await initStorage(palcade.gameservice.save, SAVE_KEYS);
// みんなのランキングは Palcade の中だけ（外では「取れない」表示）
if (palcadeHost) installRanking(palcade.gameservice.scores, palcade.gameservice.save, palcade.player.id);
const analytics = palcade.world.analytics;

const langBtn = document.getElementById("lang") as HTMLButtonElement;
/** index.html の固定文言を今の言語で入れ直す */
function applyStatic(): void {
  document.documentElement.lang = text.locale;
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n]")) {
    el.textContent = t(el.dataset.i18n as never);
  }
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n-aria]")) {
    el.setAttribute("aria-label", t(el.dataset.i18nAria as never));
  }
  const ja = text.locale === "ja";
  // CR-033: スマホ幅では 2 つ並びを隠し、切り替え先の言語だけの短い表示（EN / JA）にする（HUD を 1 行に収める）
  langBtn.innerHTML = `<span class="lang-opt${ja ? " on" : ""}">${t("lang.ja")}</span><span class="lang-opt${ja ? "" : " on"}">${t("lang.en")}</span><span class="lang-short">${ja ? "EN" : "JA"}</span>`;
  langBtn.title = ja ? "Click: English" : "クリック: 日本語";
}
applyStatic();
langBtn.addEventListener("click", () => {
  void text.setLocale(text.locale === "ja" ? "en" : "ja");
  langBtn.blur();
});

const canvas = document.getElementById("game") as HTMLCanvasElement;
const board = document.getElementById("board") as HTMLElement;
const mascot = new Mascot(
  document.getElementById("mascot") as HTMLCanvasElement,
  document.getElementById("bubble") as HTMLElement,
);
const heroineImg = document.getElementById("heroine") as HTMLImageElement;
const heroineFrame = document.getElementById("heroine-frame") as HTMLElement;

const game = new Game({
  hud: () => screens.hud(),
  mascot: (mood, line) => mascot.say(mood, line),
  roundEnd: (r) => {
    if (r.cleared && game.run.round === 1) analytics.logOnboardingFunnelStep(3, "Cleared round 1");
    if (!r.cleared) finishRun(r.record?.round ?? game.run.round, r.record?.totalScore ?? game.run.totalScore);
    screens.roundEnd(
      r,
      () => {
        game.goShop();
        screens.shop(() => {
          game.nextRound();
          screens.hide();
        });
      },
      startGame,
    );
  },
});

/** ゲームオーバー: 得点を Palcade に送り、プレイ記録を閉じる（結果・もう一回の画面はゲームのまま） */
function finishRun(round: number, totalScore: number): void {
  analytics.logOnboardingFunnelStep(4, "Game over");
  void submitRank(round, totalScore)
    .then(() => palcade.gameservice.finish())
    .catch((e) => console.error(e));
}
const screens = new Screens(game);
// CR-019 / FNC-022: タッチ端末ならスキル案内などをタッチ向けにする（.touch-only と同じ判定）
const touchMq = window.matchMedia("(hover: none)");
game.touchUi = touchMq.matches;
touchMq.addEventListener("change", (e) => {
  game.touchUi = e.matches;
});
const renderer = new Renderer(canvas);

/** タイトル → キャラ選択（CR-006） */
function startGame(): void {
  sound.unlock();
  sound.startBgm();
  game.phase = "select";
  screens.select(pickCharacter);
  mascot.say("normal", t("m.pick"));
}

let starting = false;
async function pickCharacter(id: CharacterId): Promise<void> {
  if (starting) return;
  starting = true;
  try {
    // プレイ開始（キャラを選んで盤面が始まる直前）を Palcade に知らせる
    await palcade.gameservice.start();
  } finally {
    starting = false;
  }
  analytics.logOnboardingFunnelStep(2, "Picked a character");
  mascot.palette = CHARACTERS[id].palette;
  loadHeroine(heroineImg, heroineFrame, id);
  screens.charCard(id);
  game.newGame(id);
  screens.hide();
}

screens.title(startGame);
screens.hud();
mascot.say("normal", t("m.hello"));
text.onChange(() => {
  applyStatic();
  screens.relocalize();
});

// ---- 入力: キーボード ----
const LEFT = new Set(["ArrowLeft", "KeyZ", "KeyA", "ShiftLeft"]);
const RIGHT = new Set(["ArrowRight", "KeyM", "KeyD", "Slash", "ShiftRight"]);
const LAUNCH = new Set(["Space", "ArrowDown", "Enter"]);

window.addEventListener("keydown", (e) => {
  if (LEFT.has(e.code)) game.setFlipper("L", true);
  else if (RIGHT.has(e.code)) game.setFlipper("R", true);
  else if (e.code === "KeyS") {
    if (!e.repeat) game.useSkill();
  } else if (e.code === "KeyF") {
    if (!e.repeat) game.toggleAuto();
  } else if (e.code === "KeyG") {
    if (!e.repeat) game.toggleAutoSkill();
  } else if (game.phase === "shop" && screens.isShopKey(e.code)) {
    // CR-027 / CR-029 / SCR-002 #13・#14: ショップ表示中だけ R リロール・1〜4 / Q・E でタブ切替
    // （Ctrl+R などブラウザの操作は横取りしない・押しっぱなしは 1 回）
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!e.repeat) screens.shopShortcut(e.code);
  } else if (LAUNCH.has(e.code)) {
    if (game.phase === "title" && !e.repeat) {
      startGame();
    } else if (!e.repeat) game.chargeStart();
  } else return;
  e.preventDefault();
});

window.addEventListener("keyup", (e) => {
  if (LEFT.has(e.code)) game.setFlipper("L", false);
  else if (RIGHT.has(e.code)) game.setFlipper("R", false);
  else if (LAUNCH.has(e.code)) game.chargeRelease();
  else return;
  e.preventDefault();
});

// ---- 入力: タッチ / マウス（盤面の左右半分でフリッパー、待機中は長押しで発射） ----
// CR-023: canvas ではなく盤面エリア #board 全体で受ける（縦長画面で canvas の左右に出る余白を叩いても効くように）
const pointerAction = new Map<number, "L" | "R" | "launch">();
/** ボタン・入力欄など、押下（click）を残す要素か */
const isControl = (t: EventTarget | null): boolean =>
  t instanceof Element && t.closest("button, a, input, select, textarea, label") !== null;
/**
 * CR-034: 盤面エリアとして扱うか。#board の中に加えて、盤面より下（下の余白・ホームバーのあたり）も含める
 * （連打で指が少し下にはみ出しても空振りせず、拡大の操作にもならないように）
 */
const onPlayArea = (e: { target: EventTarget | null; clientY: number }): boolean => {
  if (isControl(e.target)) return false;
  if (e.target instanceof Node && board.contains(e.target)) return true;
  return e.clientY >= board.getBoundingClientRect().bottom;
};
document.addEventListener("pointerdown", (e) => {
  if (game.phase !== "play" || !onPlayArea(e)) return;
  sound.unlock();
  let action: "L" | "R" | "launch";
  if (game.world.plungerBall() && game.world.balls.length === 1) {
    action = "launch";
    game.chargeStart();
  } else {
    const rect = canvas.getBoundingClientRect();
    action = e.clientX - rect.left < rect.width / 2 ? "L" : "R";
    game.setFlipper(action, true);
  }
  pointerAction.set(e.pointerId, action);
  e.preventDefault();
});
const pointerUp = (e: PointerEvent) => {
  const action = pointerAction.get(e.pointerId);
  if (!action) return;
  pointerAction.delete(e.pointerId);
  if (action === "launch") game.chargeRelease();
  else game.setFlipper(action, false);
};
document.addEventListener("pointerup", pointerUp);
document.addEventListener("pointercancel", pointerUp);
board.addEventListener("contextmenu", (e) => e.preventDefault());

// ---- CR-019 / FNC-022: iOS Safari のダブルタップ拡大・ピンチ拡大を止める ----
// キャンバス（盤面・配置エディタ）への素早い 2 連タップは拡大に使われるので touchstart を止める（入力は Pointer Events なので影響なし）。
// ボタンの touchend は止めない（2 回目の押下が消え、ショップの連続購入・強化が効かなくなる）。ボタン側は CSS の touch-action で止める。
// CR-023: プレイ中の盤面エリア（canvas の外の余白も）は touchstart / touchend ごと止める。
// さらに画面のどこでも、ボタン以外への素早い 2 回目の touchend を止める（iOS は touch-action だけでは連打の拡大を止めきれない）
// CR-034: プレイ中はボタン以外へのタッチを画面のどこでも止める（盤面の外に当たった指が 2 本指の拡大・ダブルタップ拡大にならないように）
const blockOnBoard = (e: TouchEvent): boolean =>
  e.target instanceof HTMLCanvasElement || (game.phase === "play" && !isControl(e.target));
document.addEventListener(
  "touchstart",
  (e) => {
    if (blockOnBoard(e)) e.preventDefault();
  },
  { passive: false },
);
let lastTouchEnd = 0;
document.addEventListener(
  "touchend",
  (e) => {
    const now = e.timeStamp;
    const quick = now - lastTouchEnd < 350;
    lastTouchEnd = now;
    if (blockOnBoard(e) || (quick && !isControl(e.target))) e.preventDefault();
  },
  { passive: false },
);
for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
}
document.addEventListener("dblclick", (e) => e.preventDefault());

// CR-034: それでも拡大・ずれが起きたら、すぐ等倍・元の位置に戻す（操作バーが画面の外に出たままにしない）。
// iOS Safari は viewport の meta を設定し直すと拡大率が 1 に戻る
const viewportMeta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
const viewportContent = viewportMeta?.content ?? "";
let resetting = false;
function resetZoom(): void {
  const vv = window.visualViewport;
  if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
  if (!vv || vv.scale <= 1.01 || !viewportMeta || resetting) return;
  resetting = true;
  viewportMeta.content = `${viewportContent}, minimum-scale=1`;
  requestAnimationFrame(() => {
    viewportMeta.content = viewportContent;
    resetting = false;
  });
}
window.visualViewport?.addEventListener("resize", resetZoom);
window.visualViewport?.addEventListener("scroll", resetZoom);
window.addEventListener("scroll", resetZoom);

// ---- スキル / オートフリッパーのボタン ----
const skillBtn = document.getElementById("btn-skill") as HTMLButtonElement;
skillBtn.addEventListener("click", () => {
  game.useSkill();
  skillBtn.blur();
});
const autoBtn = document.getElementById("btn-auto") as HTMLButtonElement;
autoBtn.addEventListener("click", () => {
  game.toggleAuto();
  autoBtn.blur();
});
const autoSkillBtn = document.getElementById("btn-autoskill") as HTMLButtonElement;
autoSkillBtn.addEventListener("click", () => {
  game.toggleAutoSkill();
  autoSkillBtn.blur();
});

// ---- ミュート ----
const muteBtn = document.getElementById("mute") as HTMLButtonElement;
muteBtn.addEventListener("click", () => {
  sound.unlock();
  sound.setMuted(!sound.muted);
  muteBtn.textContent = sound.muted ? "🔇" : "🔊";
  muteBtn.blur();
});

// SCR-001 / CR-020: 盤面は #board の大きさに追従させる。window の resize だけだと、
// iOS Safari で CSS 適用前に測った小さい大きさのまま残る（#board だけが後から広がる）
new ResizeObserver(() => renderer.resize()).observe(board);
window.addEventListener("resize", () => {
  screens.onResize();
});

// ---- ループ（固定ステップ 120Hz） ----
const STEP = 1 / 120;
let acc = 0;
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  let n = 0;
  // 重いフレーム（大量ボール）で追いつき地獄にならないよう、1 フレームの最大ステップ数を絞る
  while (acc >= STEP && n < 6) {
    game.update(STEP);
    acc -= STEP;
    n++;
  }
  if (n === 6) acc = 0;
  mascot.update(dt);
  screens.tick();
  renderer.draw(game);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// 描画ループが回り始めてから Palcade に「準備できた」と知らせる
await palcade.ready();
analytics.logOnboardingFunnelStep(1, "Loaded");

// ---- E2E / デバッグ用フック（?debug のときだけ） ----
if (new URLSearchParams(location.search).has("debug")) {
  Object.assign(window, { __pinball: game, __slots: SLOTS, __sound: sound, __palcadeHost: palcadeHost });
}
