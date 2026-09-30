// CR-002 / FNC-008 配置エディタ。盤面のスロットと倉庫の間でオブジェクトをドラッグ＆ドロップする
import { CATALOG, type ObjectInstance } from "../game/catalog";
import { type RunState, STORAGE, moveObject, stored } from "../game/state";
import { ARC, SLOTS, W } from "../game/table";
import { drawObject } from "../render/renderer";

/** 盤面の切り出し範囲（スロットがある帯だけ） */
const TOP = 70;
const BOARD_H = 470;
const TRAY_PAD = 30;
const CELL = 50;
const PER_ROW = 9;
const SNAP = 30;

interface Drag {
  obj: ObjectInstance;
  x: number;
  y: number;
}

export class PlacementEditor {
  private ctx: CanvasRenderingContext2D;
  private drag: Drag | null = null;
  private hoverSlot = -2;
  private height = BOARD_H;

  constructor(
    private canvas: HTMLCanvasElement,
    private run: RunState,
    private onChange: (moved: boolean) => void,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas2D not supported");
    this.ctx = ctx;
    canvas.addEventListener("pointerdown", (e) => this.down(e));
    canvas.addEventListener("pointermove", (e) => this.move(e));
    canvas.addEventListener("pointerup", (e) => this.up(e));
    canvas.addEventListener("pointercancel", () => this.cancel());
    this.layout();
    this.draw();
  }

  private trayRows(): number {
    return Math.max(1, Math.ceil((stored(this.run).length + 1) / PER_ROW));
  }

  private trayTop(): number {
    return BOARD_H + 6;
  }

  private layout(): void {
    this.height = BOARD_H + 6 + TRAY_PAD + this.trayRows() * CELL + 8;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = this.canvas.clientWidth || 400;
    const scale = cssW / W;
    this.canvas.style.height = `${Math.round(this.height * scale)}px`;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(this.height * scale * dpr);
    this.ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  }

  private toLogical(e: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const s = W / rect.width;
    return { x: (e.clientX - rect.left) * s, y: (e.clientY - rect.top) * s };
  }

  private slotPos(i: number): { x: number; y: number } {
    return { x: SLOTS[i].x, y: SLOTS[i].y - TOP };
  }

  private trayPos(i: number): { x: number; y: number } {
    const row = Math.floor(i / PER_ROW);
    const col = i % PER_ROW;
    return { x: 16 + CELL / 2 + col * CELL, y: this.trayTop() + TRAY_PAD + row * CELL + CELL / 2 };
  }

  private posOf(o: ObjectInstance): { x: number; y: number } {
    if (o.slot !== STORAGE) return this.slotPos(o.slot);
    return this.trayPos(stored(this.run).indexOf(o));
  }

  private pick(x: number, y: number): ObjectInstance | null {
    let best: ObjectInstance | null = null;
    let bestD = Number.POSITIVE_INFINITY;
    for (const o of this.run.objects) {
      const p = this.posOf(o);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < Math.max(CATALOG[o.kind].radius, 14) + 8 && d < bestD) {
        best = o;
        bestD = d;
      }
    }
    return best;
  }

  /** ドロップ先: スロット番号 / STORAGE / -2（どこでもない） */
  private dropTarget(x: number, y: number): number {
    if (y > this.trayTop()) return STORAGE;
    let best = -2;
    let bestD = SNAP;
    SLOTS.forEach((_, i) => {
      const p = this.slotPos(i);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) {
        best = i;
        bestD = d;
      }
    });
    return best;
  }

  private down(e: PointerEvent): void {
    const { x, y } = this.toLogical(e);
    const o = this.pick(x, y);
    if (!o) return;
    this.drag = { obj: o, x, y };
    this.canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
    this.draw();
  }

  private move(e: PointerEvent): void {
    if (!this.drag) return;
    const { x, y } = this.toLogical(e);
    this.drag.x = x;
    this.drag.y = y;
    this.hoverSlot = this.dropTarget(x, y);
    this.draw();
  }

  private up(e: PointerEvent): void {
    if (!this.drag) return;
    const { x, y } = this.toLogical(e);
    const to = this.dropTarget(x, y);
    const obj = this.drag.obj;
    this.drag = null;
    this.hoverSlot = -2;
    let moved = false;
    if (to !== -2 && to !== obj.slot) moved = moveObject(this.run, obj.id, to).ok;
    this.layout();
    this.draw();
    this.onChange(moved);
  }

  private cancel(): void {
    this.drag = null;
    this.hoverSlot = -2;
    this.draw();
  }

  draw(): void {
    const c = this.ctx;
    c.clearRect(0, 0, W, this.height);
    // 盤面
    c.save();
    c.fillStyle = "rgba(15, 23, 42, 0.6)";
    c.fillRect(0, 0, W, BOARD_H);
    c.strokeStyle = "rgba(103, 232, 249, 0.6)";
    c.lineWidth = 3;
    c.beginPath();
    c.arc(ARC.cx, ARC.cy - TOP, ARC.r, Math.PI, Math.PI * 2);
    c.moveTo(6, ARC.cy - TOP);
    c.lineTo(6, BOARD_H);
    c.moveTo(474, ARC.cy - TOP);
    c.lineTo(474, BOARD_H);
    c.stroke();
    c.restore();
    // スロット
    const used = new Set(this.run.objects.filter((o) => o.slot !== STORAGE).map((o) => o.slot));
    SLOTS.forEach((_, i) => {
      const p = this.slotPos(i);
      c.save();
      const hover = this.drag && this.hoverSlot === i;
      c.strokeStyle = hover ? "#fde047" : used.has(i) ? "rgba(148,163,184,0.15)" : "rgba(148,163,184,0.5)";
      c.lineWidth = hover ? 3 : 1.5;
      c.setLineDash(hover ? [] : [3, 4]);
      c.beginPath();
      c.arc(p.x, p.y, hover ? 26 : 16, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    });
    // 倉庫
    const tt = this.trayTop();
    c.save();
    const trayHover = this.drag && this.hoverSlot === STORAGE;
    c.fillStyle = trayHover ? "rgba(253, 224, 71, 0.15)" : "rgba(255,255,255,0.05)";
    c.strokeStyle = trayHover ? "#fde047" : "rgba(167, 139, 250, 0.5)";
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(4, tt, W - 8, this.height - tt - 4, 12);
    c.fill();
    c.stroke();
    c.fillStyle = "#c4b5fd";
    c.font = "700 15px system-ui, sans-serif";
    c.textBaseline = "middle";
    c.fillText(`倉庫（ここへドロップで外す）… ${stored(this.run).length} 個`, 16, tt + TRAY_PAD / 2 + 2);
    c.restore();
    // オブジェクト
    for (const o of this.run.objects) {
      if (this.drag?.obj === o) continue;
      const p = this.posOf(o);
      drawObject(c, o.kind, o.level, p.x, p.y, 0, 0);
    }
    if (this.drag) {
      c.save();
      c.globalAlpha = 0.9;
      drawObject(c, this.drag.obj.kind, this.drag.obj.level, this.drag.x, this.drag.y, 0.4, 0);
      c.restore();
    }
  }
}
