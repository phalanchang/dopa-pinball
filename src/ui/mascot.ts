// FNC-007 猫マスコット（Canvas 描画）とセリフ吹き出し。女の子画像の差し込み口もここ
import HEROINES from "virtual:heroines";
import type { Palette } from "../game/characters";
import { CHARACTERS } from "../game/characters";
import type { Mood } from "../game/game";

const S = 160;

export class Mascot {
  private ctx: CanvasRenderingContext2D;
  private mood: Mood = "normal";
  private moodTimer = 0;
  private bounce = 0;
  private t = 0;
  private bubbleTimer = 0;
  palette: Palette = CHARACTERS.mike.palette;

  constructor(
    canvas: HTMLCanvasElement,
    private bubble: HTMLElement,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas2D not supported");
    this.ctx = ctx;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = S * dpr;
    canvas.height = S * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  say(mood: Mood, line: string): void {
    this.mood = mood;
    this.moodTimer = mood === "normal" ? 0 : 2.5;
    this.bounce = mood === "sad" ? 0.3 : 1;
    this.bubble.textContent = line;
    this.bubble.classList.remove("pop");
    void this.bubble.offsetWidth;
    this.bubble.classList.add("pop", "show");
    this.bubbleTimer = 4;
  }

  update(dt: number): void {
    this.t += dt;
    this.bounce = Math.max(0, this.bounce - dt * 2);
    if (this.moodTimer > 0) {
      this.moodTimer -= dt;
      if (this.moodTimer <= 0) this.mood = "normal";
    }
    if (this.bubbleTimer > 0) {
      this.bubbleTimer -= dt;
      if (this.bubbleTimer <= 0) this.bubble.classList.remove("show");
    }
    this.draw();
  }

  private draw(): void {
    drawCat(this.ctx, this.palette, this.mood, this.t, this.bounce);
  }
}

export function drawCat(
  c: CanvasRenderingContext2D,
  pal: Palette,
  mood: Mood,
  t: number,
  bounce: number,
): void {
  c.clearRect(0, 0, S, S);
  const hop = -Math.abs(Math.sin(bounce * Math.PI * 3)) * 18 * bounce;
  const breathe = Math.sin(t * 2) * 1.5;
  c.save();
  c.translate(80, 92 + hop);
  // しっぽ
  c.strokeStyle = pal.stripe;
  c.lineWidth = 10;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(36, 40);
  c.quadraticCurveTo(66, 30 + Math.sin(t * 3) * 12, 58, 0 + Math.sin(t * 3) * 8);
  c.stroke();
  // 体
  c.fillStyle = pal.body;
  c.beginPath();
  c.ellipse(0, 44, 38, 26 + breathe, 0, 0, Math.PI * 2);
  c.fill();
  // 耳
  for (const sx of [-1, 1]) {
    c.fillStyle = pal.body;
    c.beginPath();
    c.moveTo(sx * 40, -18);
    c.lineTo(sx * 30, -58);
    c.lineTo(sx * 8, -34);
    c.closePath();
    c.fill();
    c.fillStyle = pal.ear;
    c.beginPath();
    c.moveTo(sx * 34, -24);
    c.lineTo(sx * 29, -48);
    c.lineTo(sx * 16, -34);
    c.closePath();
    c.fill();
  }
  // 顔
  c.fillStyle = pal.face;
  c.beginPath();
  c.ellipse(0, -6, 46, 38, 0, 0, Math.PI * 2);
  c.fill();
  // しま
  c.strokeStyle = pal.stripe;
  c.lineWidth = 3;
  for (const dx of [-10, 0, 10]) {
    c.beginPath();
    c.moveTo(dx, -42);
    c.lineTo(dx, -32);
    c.stroke();
  }
  // 目
  const blink = t % 3.2 < 0.12;
  c.fillStyle = pal.ink;
  c.strokeStyle = pal.ink;
  c.lineWidth = 3;
  for (const sx of [-1, 1]) {
    const ex = sx * 17;
    const ey = -8;
    if (mood === "happy") {
      c.beginPath();
      c.arc(ex, ey + 3, 7, Math.PI * 1.1, Math.PI * 1.9);
      c.stroke();
    } else if (mood === "sad") {
      c.beginPath();
      c.arc(ex, ey - 2, 7, Math.PI * 0.15, Math.PI * 0.85);
      c.stroke();
      c.fillStyle = "#60a5fa";
      c.beginPath();
      c.ellipse(ex + sx * 4, ey + 12 + ((t * 20) % 10), 2.5, 4, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = pal.ink;
    } else if (blink) {
      c.beginPath();
      c.moveTo(ex - 6, ey);
      c.lineTo(ex + 6, ey);
      c.stroke();
    } else {
      const big = mood === "wow" ? 9 : 7;
      c.beginPath();
      c.ellipse(ex, ey, big * 0.8, big, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#fff";
      c.beginPath();
      c.arc(ex + 2, ey - 3, big * 0.35, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = pal.ink;
    }
  }
  // ほっぺ
  c.fillStyle = "rgba(251, 113, 133, 0.55)";
  for (const sx of [-1, 1]) {
    c.beginPath();
    c.ellipse(sx * 30, 8, 7, 4.5, 0, 0, Math.PI * 2);
    c.fill();
  }
  // 口
  c.strokeStyle = pal.ink;
  c.lineWidth = 2.5;
  c.beginPath();
  if (mood === "wow") {
    c.fillStyle = "#be123c";
    c.ellipse(0, 12, 6, 8, 0, 0, Math.PI * 2);
    c.fill();
  } else if (mood === "sad") {
    c.arc(0, 16, 6, Math.PI * 1.15, Math.PI * 1.85);
    c.stroke();
  } else {
    c.moveTo(-9, 6);
    c.quadraticCurveTo(-4.5, 12, 0, 6);
    c.quadraticCurveTo(4.5, 12, 9, 6);
    c.stroke();
  }
  // ひげ
  c.lineWidth = 1.5;
  for (const sx of [-1, 1]) {
    for (const dy of [-2, 5]) {
      c.beginPath();
      c.moveTo(sx * 26, 2 + dy);
      c.lineTo(sx * 52, dy * 1.6);
      c.stroke();
    }
  }
  c.restore();
  // きらきら（happy/wow）
  if (mood === "happy" || mood === "wow") {
    c.fillStyle = "#fde047";
    for (let i = 0; i < 4; i++) {
      const a = t * 2 + (i * Math.PI) / 2;
      const x = 80 + Math.cos(a) * 68;
      const y = 70 + Math.sin(a) * 50;
      c.beginPath();
      c.arc(x, y, 2 + Math.sin(t * 8 + i) * 1.5, 0, Math.PI * 2);
      c.fill();
    }
  }
}

/**
 * 女の子画像の差し込み口（別 PJ で作成）。`public/assets/heroine-<キャラID>.png` → `heroine.png` の順に、
 * ビルド時に存在が分かっているものだけ表示する（無い画像を読みに行って 404 を出さない）
 */
export function loadHeroine(img: HTMLImageElement, frame: HTMLElement, id: string): void {
  const file = [`heroine-${id}.png`, "heroine.png"].find((f) => HEROINES.includes(f));
  if (!file) {
    frame.classList.remove("has-image");
    img.removeAttribute("src");
    return;
  }
  img.onload = () => frame.classList.add("has-image");
  img.onerror = () => frame.classList.remove("has-image");
  img.src = `./assets/${file}`;
}
