import { sound } from "./audio/audio";
import { Game } from "./game/game";
import { Renderer } from "./render/renderer";
import { Mascot, loadHeroine } from "./ui/mascot";
import { Screens } from "./ui/screens";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const board = document.getElementById("board") as HTMLElement;
const mascot = new Mascot(
  document.getElementById("mascot") as HTMLCanvasElement,
  document.getElementById("bubble") as HTMLElement,
);
loadHeroine(
  document.getElementById("heroine") as HTMLImageElement,
  document.getElementById("heroine-frame") as HTMLElement,
);

const game = new Game({
  hud: () => screens.hud(),
  mascot: (mood, line) => mascot.say(mood, line),
  roundEnd: (r) =>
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
    ),
});
const screens = new Screens(game);
const renderer = new Renderer(canvas);

function startGame(): void {
  sound.unlock();
  sound.startBgm();
  game.newGame();
  screens.hide();
}

screens.title(startGame);
screens.hud();
mascot.say("normal", "にゃ！ピンボールで遊ぶにゃ？");

// ---- 入力: キーボード ----
const LEFT = new Set(["ArrowLeft", "KeyZ", "KeyA", "ShiftLeft"]);
const RIGHT = new Set(["ArrowRight", "KeyM", "KeyD", "Slash", "ShiftRight"]);
const LAUNCH = new Set(["Space", "ArrowDown", "Enter"]);

window.addEventListener("keydown", (e) => {
  if (LEFT.has(e.code)) game.setFlipper("L", true);
  else if (RIGHT.has(e.code)) game.setFlipper("R", true);
  else if (LAUNCH.has(e.code)) {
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
const pointerAction = new Map<number, "L" | "R" | "launch">();
canvas.addEventListener("pointerdown", (e) => {
  if (game.phase !== "play") return;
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
  canvas.setPointerCapture(e.pointerId);
  e.preventDefault();
});
const pointerUp = (e: PointerEvent) => {
  const action = pointerAction.get(e.pointerId);
  if (!action) return;
  pointerAction.delete(e.pointerId);
  if (action === "launch") game.chargeRelease();
  else game.setFlipper(action, false);
};
canvas.addEventListener("pointerup", pointerUp);
canvas.addEventListener("pointercancel", pointerUp);
board.addEventListener("contextmenu", (e) => e.preventDefault());

// ---- ミュート ----
const muteBtn = document.getElementById("mute") as HTMLButtonElement;
muteBtn.addEventListener("click", () => {
  sound.unlock();
  sound.setMuted(!sound.muted);
  muteBtn.textContent = sound.muted ? "🔇" : "🔊";
  muteBtn.blur();
});

window.addEventListener("resize", () => renderer.resize());

// ---- ループ（固定ステップ 120Hz） ----
const STEP = 1 / 120;
let acc = 0;
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  let n = 0;
  while (acc >= STEP && n < 12) {
    game.update(STEP);
    acc -= STEP;
    n++;
  }
  if (n === 12) acc = 0;
  mascot.update(dt);
  renderer.draw(game);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- E2E / デバッグ用フック（?debug のときだけ） ----
if (new URLSearchParams(location.search).has("debug")) {
  Object.assign(window, { __pinball: game });
}
