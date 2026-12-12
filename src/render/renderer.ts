// SCR-001 盤面の描画（Canvas2D）
import { CATALOG, type ObjectKind } from "../game/catalog";
import { FACILITIES, FAN_ZONES, KICKER_POS, LIFT_ZONE } from "../game/facilities";
import type { Game } from "../game/game";
import { GEMS, type GemInstance, type GemKind, type GemRank } from "../game/gems";
import { STORAGE } from "../game/state";
import { ARC, H, LANE_X, PLUNGER_POS, SLOTS, W } from "../game/table";

const TAU = Math.PI * 2;

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private stars = Array.from({ length: 70 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    s: Math.random() * 1.6 + 0.3,
    t: Math.random() * TAU,
  }));

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas2D not supported");
    this.ctx = ctx;
    this.resize();
  }

  resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const scale = Math.min(rect.width / W, rect.height / H);
    const cssW = Math.floor(W * scale);
    const cssH = Math.floor(H * scale);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.canvas.width = Math.floor(cssW * dpr);
    this.canvas.height = Math.floor(cssH * dpr);
    this.ctx.setTransform((cssW * dpr) / W, 0, 0, (cssH * dpr) / H, 0, 0);
  }

  draw(g: Game): void {
    const ctx = this.ctx;
    const heat = Math.min(1, g.combo / 20);
    ctx.save();
    this.background(g.time, heat);
    if (g.fx.shake > 0) {
      ctx.translate((Math.random() - 0.5) * g.fx.shake, (Math.random() - 0.5) * g.fx.shake);
    }
    this.table(g, heat);
    this.facilities(g);
    this.slots(g);
    this.objects(g);
    this.flippers(g);
    this.plunger(g);
    this.balls(g);
    g.fx.draw(ctx);
    ctx.restore();
    this.overlays(g);
    if (g.fx.flash > 0) {
      ctx.save();
      ctx.globalAlpha = g.fx.flash * 0.6;
      ctx.fillStyle = g.fx.flashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  /** スキル発動中の縁取り・制限時間の警告 */
  private overlays(g: Game): void {
    const ctx = this.ctx;
    const edge = (color: string, alpha: number, width: number) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.shadowColor = color;
      ctx.shadowBlur = 30;
      ctx.strokeRect(width / 2, width / 2, W - width, H - width);
      ctx.restore();
    };
    if (g.phase === "play" && g.skillTime > 0) edge(g.character.color, 0.5 + 0.3 * Math.sin(g.time * 12), 10);
    if (g.phase === "play" && g.timeLeft !== null && g.timeLeft <= 10 && !g.targetReached) {
      edge("#ef4444", 0.35 + 0.35 * Math.sin(g.time * 10), 14);
    }
  }

  private facilities(g: Game): void {
    const ctx = this.ctx;
    const f = g.world.facilities;
    const t = g.time;
    if (f.fan > 0) {
      ctx.save();
      for (const z of FAN_ZONES) {
        const grad = ctx.createLinearGradient(0, z.y1, 0, z.y0);
        grad.addColorStop(0, "rgba(147,197,253,0.18)");
        grad.addColorStop(1, "rgba(147,197,253,0)");
        ctx.fillStyle = grad;
        ctx.fillRect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0);
        ctx.strokeStyle = FACILITIES.fan.color;
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = 2;
        for (let i = 0; i < 4 + f.fan; i++) {
          const x = z.x0 + ((i * 13) % (z.x1 - z.x0));
          const y = z.y1 - ((t * (180 + 40 * f.fan) + i * 57) % (z.y1 - z.y0) || 0);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y - 14);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    if (f.lift > 0) {
      ctx.save();
      const z = LIFT_ZONE;
      ctx.globalAlpha = 0.25 + 0.1 * Math.sin(t * 4);
      ctx.fillStyle = FACILITIES.lift.color;
      ctx.font = "900 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      for (const x of [40, 400]) {
        for (let k = 0; k < 3; k++) {
          const y = z.y0 + 20 - ((t * 40 + k * 18) % 54);
          ctx.fillText("▲", x, y + 40);
        }
      }
      ctx.restore();
    }
    if (f.kicker > 0) {
      const ready = g.world.kickerReady();
      ctx.save();
      ctx.shadowColor = FACILITIES.kicker.color;
      ctx.shadowBlur = ready ? 20 : 0;
      ctx.fillStyle = ready ? FACILITIES.kicker.color : "rgba(251,191,36,0.2)";
      ctx.beginPath();
      ctx.arc(KICKER_POS.x, KICKER_POS.y, KICKER_POS.r * (ready ? 1 + 0.1 * Math.sin(t * 8) : 0.7), 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  private background(t: number, heat: number): void {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    const hue = 260 - heat * 60;
    grad.addColorStop(0, `hsl(${hue}, 55%, 10%)`);
    grad.addColorStop(1, `hsl(${hue + 40}, 60%, 6%)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // 格子
    ctx.save();
    ctx.strokeStyle = `hsla(${hue + 30}, 80%, 60%, ${0.06 + heat * 0.08})`;
    ctx.lineWidth = 1;
    const off = (t * 20) % 40;
    ctx.beginPath();
    for (let y = -40 + off; y < H; y += 40) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    for (let x = 0; x < W; x += 40) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    ctx.stroke();
    for (const s of this.stars) {
      ctx.globalAlpha = 0.3 + 0.3 * Math.sin(t * 2 + s.t);
      ctx.fillStyle = "#fff";
      ctx.fillRect(s.x, s.y, s.s, s.s);
    }
    ctx.restore();
  }

  private glowStroke(color: string, width: number, blur: number, path: () => void): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
    ctx.beginPath();
    path();
    ctx.stroke();
    ctx.restore();
  }

  private table(g: Game, heat: number): void {
    const ctx = this.ctx;
    const edge = `hsl(${190 + heat * 120}, 90%, 65%)`;
    // 盤面の床
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.35)";
    ctx.beginPath();
    ctx.arc(ARC.cx, ARC.cy, ARC.r, Math.PI, TAU);
    ctx.lineTo(474, H);
    ctx.lineTo(6, H);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // 壁
    this.glowStroke(edge, 4, 14, () => {
      for (const w of g.world.walls) {
        if (w.kick) continue;
        ctx.moveTo(w.ax, w.ay);
        ctx.lineTo(w.bx, w.by);
      }
    });
    // スリングショット
    this.glowStroke("#fde047", 6, 18, () => {
      for (const w of g.world.walls) {
        if (!w.kick) continue;
        ctx.moveTo(w.ax, w.ay);
        ctx.lineTo(w.bx, w.by);
      }
    });
    // ドレイン警告
    ctx.save();
    const dg = ctx.createLinearGradient(0, H - 60, 0, H);
    dg.addColorStop(0, "rgba(239,68,68,0)");
    dg.addColorStop(1, "rgba(239,68,68,0.25)");
    ctx.fillStyle = dg;
    ctx.fillRect(6, H - 60, LANE_X - 6, 60);
    ctx.restore();
  }

  private slots(g: Game): void {
    const ctx = this.ctx;
    const used = new Set(g.run.objects.filter((o) => o.slot !== STORAGE).map((o) => o.slot));
    ctx.save();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.18)";
    ctx.setLineDash([3, 4]);
    SLOTS.forEach((s, i) => {
      if (used.has(i)) return;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 12, 0, TAU);
      ctx.stroke();
    });
    ctx.restore();
  }

  private objects(g: Game): void {
    for (const o of g.run.objects) {
      if (o.slot === STORAGE) continue;
      const s = SLOTS[o.slot];
      const p = g.pulse.get(o.id) ?? 0;
      drawObject(this.ctx, o.kind, o.level, s.x, s.y, p, g.time, o.sockets);
    }
  }

  private flippers(g: Game): void {
    const ctx = this.ctx;
    for (const f of g.world.flippers) {
      const tip = g.world.flipperTip(f);
      const a = f.angle;
      const n = { x: -Math.sin(a), y: Math.cos(a) };
      const r0 = 11;
      const r1 = 6;
      ctx.save();
      ctx.shadowColor = "#f0abfc";
      ctx.shadowBlur = f.pressed ? 26 : 12;
      const grad = ctx.createLinearGradient(f.px, f.py, tip.x, tip.y);
      grad.addColorStop(0, "#f5d0fe");
      grad.addColorStop(1, "#c026d3");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(f.px + n.x * r0, f.py + n.y * r0);
      ctx.lineTo(tip.x + n.x * r1, tip.y + n.y * r1);
      ctx.arc(tip.x, tip.y, r1, a + Math.PI / 2, a - Math.PI / 2, true);
      ctx.lineTo(f.px - n.x * r0, f.py - n.y * r0);
      ctx.arc(f.px, f.py, r0, a - Math.PI / 2, a + Math.PI / 2, true);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(f.px, f.py, 3.5, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  private plunger(g: Game): void {
    const ctx = this.ctx;
    const c = g.charging ? g.charge : 0;
    const top = PLUNGER_POS.y + 10 + c * 18;
    ctx.save();
    // ばね
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    const coils = 6;
    for (let i = 0; i <= coils * 2; i++) {
      const y = top + ((H - top) * i) / (coils * 2);
      const x = PLUNGER_POS.x + (i % 2 === 0 ? -9 : 9);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(PLUNGER_POS.x - 14, top - 3, 28, 6);
    // チャージゲージ
    if (g.world.plungerBall()) {
      const gh = 120;
      const gx = 478 - 6;
      const gy = PLUNGER_POS.y - 20;
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      ctx.fillRect(gx - 3, gy - gh, 4, gh);
      ctx.fillStyle = `hsl(${120 - c * 120}, 90%, 60%)`;
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 10;
      ctx.fillRect(gx - 3, gy - gh * c, 4, gh * c);
      if (!g.charging && g.phase === "play") {
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 0.5 + 0.5 * Math.sin(g.time * 6);
        ctx.fillStyle = "#fde68a";
        ctx.font = "900 11px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("▲", PLUNGER_POS.x, PLUNGER_POS.y - 36);
      }
    }
    ctx.restore();
  }

  private balls(g: Game): void {
    const ctx = this.ctx;
    const many = g.world.balls.length > 40;
    // CR-030: 300 個を超えたら、描き置きの玉の絵を貼るだけにする（軌跡・発光・倍率の文字なし）
    if (g.world.balls.length > LIGHT_DRAW_BALLS) {
      for (const b of g.world.balls)
        ctx.drawImage(ballSprite(b.mult), b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
      return;
    }
    for (const b of g.world.balls) {
      const hot = b.mult > 1;
      const col = hot ? multColor(b.mult) : "#e0f2fe";
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      b.trail.forEach((p, i) => {
        const a = i / b.trail.length;
        ctx.globalAlpha = a * 0.35;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(p.x, p.y, b.r * a, 0, TAU);
        ctx.fill();
      });
      ctx.restore();
      ctx.save();
      ctx.shadowColor = col;
      ctx.shadowBlur = many ? 0 : hot ? 22 : 12;
      // CR-009: 倍率ボールは発光に頼らず本体の色で示す（大量時は発光を省くため）
      const grad = ctx.createRadialGradient(b.x - 3, b.y - 3, 1, b.x, b.y, b.r);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.5, hot ? col : "#cbd5e1");
      grad.addColorStop(1, hot ? multDark(b.mult) : "#475569");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fill();
      if (hot && many) {
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (hot) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#fff";
        ctx.font = "900 11px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`×${b.mult.toFixed(1)}`, b.x, b.y - 15);
      }
      ctx.restore();
    }
  }
}

/** CR-030 / FNC-009: これを超えたら軽量描画 */
export const LIGHT_DRAW_BALLS = 300;
const SPRITE_PX = 64;
const sprites = new Map<number, HTMLCanvasElement>();

/** 倍率ごと（0.5 刻み）の玉の絵。倍率つきは CR-009 と同じく白い縁で見分ける */
function ballSprite(mult: number): HTMLCanvasElement {
  const key = mult > 1 ? Math.round(mult * 2) / 2 : 1;
  let spr = sprites.get(key);
  if (spr) return spr;
  spr = document.createElement("canvas");
  spr.width = spr.height = SPRITE_PX;
  const c = spr.getContext("2d") as CanvasRenderingContext2D;
  const h = SPRITE_PX / 2;
  const hot = key > 1;
  const col = hot ? multColor(key) : "#e0f2fe";
  const grad = c.createRadialGradient(h * 0.75, h * 0.75, 1, h, h, h);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.5, hot ? col : "#cbd5e1");
  grad.addColorStop(1, hot ? multDark(key) : "#475569");
  c.fillStyle = grad;
  c.beginPath();
  c.arc(h, h, hot ? h - 3 : h, 0, TAU);
  c.fill();
  if (hot) {
    c.strokeStyle = "#fff";
    c.lineWidth = 5;
    c.stroke();
  }
  sprites.set(key, spr);
  return spr;
}

/** 倍率が高いほど濃く・派手な色（×20 で頂点） */
export function multColor(mult: number): string {
  const t = Math.min(1, (mult - 1) / 19);
  return `hsl(${Math.round(280 - t * 330)}, 95%, ${Math.round(65 - t * 10)}%)`;
}

function multDark(mult: number): string {
  const t = Math.min(1, (mult - 1) / 19);
  return `hsl(${Math.round(280 - t * 330)}, 90%, 25%)`;
}

function shade(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) * 0.35;
  const gg = ((n >> 8) & 255) * 0.35;
  const b = (n & 255) * 0.35;
  return `rgb(${r | 0}, ${gg | 0}, ${b | 0})`;
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.45;
    const a = rot + (i * Math.PI) / 5;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

/** 宝石の形（上が平らな多角形）のパスを作る */
function gemShape(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x - r * 0.55, y - r * 0.7);
  ctx.lineTo(x + r * 0.55, y - r * 0.7);
  ctx.lineTo(x + r, y - r * 0.15);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y - r * 0.15);
  ctx.closePath();
}

/** CR-015: 宝石アイコン（ショップの宝石枠・宝石袋で使う）。ランクが高いほど縁が光る */
export function drawGem(
  ctx: CanvasRenderingContext2D,
  gem: GemKind,
  rank: GemRank,
  x: number,
  y: number,
  r: number,
  t = 0,
): void {
  const color = GEMS[gem].color;
  ctx.save();
  ctx.shadowColor = rank >= 4 ? "#fde047" : color;
  ctx.shadowBlur = 4 + rank * 4 + (rank >= 4 ? Math.sin(t * 6) * 4 : 0);
  const grad = ctx.createLinearGradient(x, y - r, x, y + r);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.3, color);
  grad.addColorStop(1, shade(color));
  ctx.fillStyle = grad;
  gemShape(ctx, x, y, r);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = rank >= 3 ? 2 : 1.2;
  ctx.strokeStyle = rank >= 4 ? "#fde047" : "rgba(255,255,255,0.85)";
  ctx.stroke();
  // 面のハイライト
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.55, y - r * 0.7);
  ctx.lineTo(x - r * 0.2, y - r * 0.15);
  ctx.lineTo(x + r * 0.2, y - r * 0.15);
  ctx.lineTo(x + r * 0.55, y - r * 0.7);
  ctx.stroke();
  ctx.restore();
}

export function drawObject(
  ctx: CanvasRenderingContext2D,
  kind: ObjectKind,
  level: number,
  x: number,
  y: number,
  pulse: number,
  t: number,
  sockets?: readonly (GemInstance | null)[],
): void {
  const def = CATALOG[kind];
  const r = def.radius * (1 + pulse * 0.25);
  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = def.color;
  ctx.shadowBlur = 10 + pulse * 25;
  // 本体
  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.25, def.color);
  grad.addColorStop(1, shade(def.color));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2;
  ctx.strokeStyle = pulse > 0 ? "#fff" : "rgba(255,255,255,0.6)";
  ctx.stroke();
  // アイコン
  ctx.fillStyle = "rgba(15,23,42,0.85)";
  ctx.strokeStyle = "rgba(15,23,42,0.85)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const fs = Math.round(r * 1.1);
  ctx.font = `900 ${fs}px system-ui, sans-serif`;
  switch (kind) {
    case "bumper":
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, TAU);
      ctx.stroke();
      star(ctx, 0, 0, r * 0.4, t * 2);
      break;
    case "coin":
      ctx.fillText("$", 0, 1);
      break;
    case "mult":
      ctx.fillText("×", 0, 1);
      break;
    case "lucky":
      ctx.fillText("7", 0, 1);
      break;
    case "bomb":
      ctx.beginPath();
      ctx.arc(0, 2, r * 0.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = Math.sin(t * 20) > 0 ? "#fef08a" : "#f97316";
      ctx.beginPath();
      ctx.arc(r * 0.35, -r * 0.45, 3, 0, TAU);
      ctx.fill();
      break;
    case "zap":
      ctx.beginPath();
      ctx.moveTo(r * 0.15, -r * 0.7);
      ctx.lineTo(-r * 0.35, r * 0.1);
      ctx.lineTo(0, r * 0.1);
      ctx.lineTo(-r * 0.15, r * 0.7);
      ctx.lineTo(r * 0.35, -r * 0.1);
      ctx.lineTo(0, -r * 0.1);
      ctx.closePath();
      ctx.fill();
      break;
    case "split":
      ctx.beginPath();
      ctx.arc(-r * 0.28, 0, r * 0.26, 0, TAU);
      ctx.arc(r * 0.28, 0, r * 0.26, 0, TAU);
      ctx.fill();
      break;
    case "gemtoy":
      gemShape(ctx, 0, 0, r * 0.6);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.beginPath();
      ctx.arc(Math.cos(t * 3) * r * 0.2, -r * 0.15, 2, 0, TAU);
      ctx.fill();
      break;
    case "peg":
      break;
  }
  // CR-015: 宝石ソケット（下側に並ぶ小さな穴。嵌まっていれば宝石色）
  if (sockets?.length) {
    const n = sockets.length;
    const sr = Math.max(2.6, Math.min(4, r * 0.22));
    for (let i = 0; i < n; i++) {
      const a = Math.PI / 2 + (i - (n - 1) / 2) * 0.55;
      const sx = Math.cos(a) * (r + sr + 1);
      const sy = Math.sin(a) * (r + sr + 1);
      const g = sockets[i];
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, TAU);
      ctx.fillStyle = g ? GEMS[g.gem].color : "rgba(15,23,42,0.9)";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = g ? "#fff" : "rgba(255,255,255,0.7)";
      ctx.stroke();
    }
  }
  // レベル表示（ドット）
  if (level > 5) {
    ctx.shadowBlur = 0;
    ctx.font = "900 11px system-ui, sans-serif";
    const label = `${level}`;
    const w = ctx.measureText(label).width + 8;
    ctx.fillStyle = "rgba(15,23,42,0.9)";
    ctx.strokeStyle = level >= 20 ? "#fde047" : "#fff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -r - 16, w, 14, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = level >= 20 ? "#fde047" : "#fff";
    ctx.fillText(label, 0, -r - 8.5);
  } else if (level > 1) {
    ctx.fillStyle = "#fff";
    for (let i = 0; i < level; i++) {
      const a = -Math.PI / 2 + (i - (level - 1) / 2) * 0.5;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * (r + 6), Math.sin(a) * (r + 6), 2.2, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}
