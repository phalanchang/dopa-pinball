import { CATALOG, MAX_LEVEL, type ObjectInstance } from "../game/catalog";
import {
  type ActionResult,
  type RunState,
  STORAGE,
  moveObject,
  objectUpgradeCost,
  sellValue,
  stored,
} from "../game/state";
import { ARC, SLOTS, W } from "../game/table";
// CR-002 / CR-008 / FNC-008 ショップの盤面エディタ。
// タップ = 強化、長押し = 連続強化、ドラッグ = スロット・倉庫の間で付け替え、売却箱へドラッグ = 売却（CR-014）
import { t } from "../i18n";
import { drawObject } from "../render/renderer";

/** 盤面の切り出し範囲（スロットがある帯だけ） */
const TOP = 70;
const BOARD_H = 470;
const TRAY_PAD = 26;
const CELL = 48;
const PER_ROW = 9;
/** 倉庫 1 行に並べる数（右端の 1 マスは売却箱） */
const STORE_PER_ROW = PER_ROW - 1;
/** ドロップ先「売却箱」（CR-014） */
const SELL = -3;
const SELL_X = 16 + STORE_PER_ROW * CELL - 2;
const SNAP = 30;
/** これ以上動いたらドラッグ扱い（論理 px） */
const DRAG_START = 8;
const HOLD_DELAY = 350;
const HOLD_REPEAT = 90;

interface Press {
  obj: ObjectInstance;
  x0: number;
  y0: number;
  x: number;
  y: number;
  dragging: boolean;
  repeats: number;
}

interface Pop {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  size: number;
}

export interface EditorHandlers {
  /** 強化を試みる。結果に応じて画面側が音・所持金表示を更新する */
  upgrade: (o: ObjectInstance) => ActionResult;
  moved: () => void;
  /** CR-014: 売却。成功したら戻った額、失敗なら null */
  sell: (o: ObjectInstance) => number | null;
  select: (o: ObjectInstance | null) => void;
}

export class PlacementEditor {
  private ctx: CanvasRenderingContext2D;
  private press: Press | null = null;
  private hoverSlot = -2;
  private height = BOARD_H;
  private scale = 1;
  private selected: ObjectInstance | null = null;
  private pulse = new Map<number, number>();
  private shake = new Map<number, number>();
  private pops: Pop[] = [];
  private holdTimer = 0;
  private repeatTimer = 0;
  private animating = false;
  private last = 0;
  /** CR-031: true を返す物は薄く描く（絞り込み）。操作はそのまま */
  dimmed: ((o: ObjectInstance) => boolean) | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private run: RunState,
    private on: EditorHandlers,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas2D not supported");
    this.ctx = ctx;
    canvas.addEventListener("pointerdown", (e) => this.down(e));
    canvas.addEventListener("pointermove", (e) => this.move(e));
    canvas.addEventListener("pointerup", (e) => this.up(e));
    canvas.addEventListener("pointercancel", () => this.cancel());
    canvas.addEventListener("pointerleave", () => {
      if (!this.press) this.hover(null);
    });
  }

  private trayRows(): number {
    return Math.max(1, Math.ceil((stored(this.run).length + 1) / STORE_PER_ROW));
  }

  private trayTop(): number {
    return BOARD_H + 6;
  }

  /** 論理サイズ（倉庫の行数で高さが変わる） */
  logicalHeight(): number {
    return BOARD_H + 6 + TRAY_PAD + this.trayRows() * CELL + 6;
  }

  /** 指定の幅・高さに収まる最大サイズで描く（CR-008: スクロールさせない） */
  fit(maxW: number, maxH: number): void {
    this.height = this.logicalHeight();
    this.scale = Math.max(0.3, Math.min(maxW / W, maxH / this.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = W * this.scale;
    const cssH = this.height * this.scale;
    this.canvas.style.width = `${Math.floor(cssW)}px`;
    this.canvas.style.height = `${Math.floor(cssH)}px`;
    this.canvas.width = Math.floor(cssW * dpr);
    this.canvas.height = Math.floor(cssH * dpr);
    this.ctx.setTransform(this.scale * dpr, 0, 0, this.scale * dpr, 0, 0);
    this.draw();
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
    const row = Math.floor(i / STORE_PER_ROW);
    const col = i % STORE_PER_ROW;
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
      if (d < Math.max(CATALOG[o.kind].radius, 16) + 8 && d < bestD) {
        best = o;
        bestD = d;
      }
    }
    return best;
  }

  /** 売却箱の矩形（倉庫トレイ 1 行目の右端） */
  private sellBox(): { x: number; y: number; w: number; h: number } {
    return { x: SELL_X, y: this.trayTop() + TRAY_PAD - 2, w: W - 10 - SELL_X, h: CELL + 2 };
  }

  /** ドロップ先: スロット番号 / STORAGE / SELL / -2（どこでもない） */
  private dropTarget(x: number, y: number): number {
    const b = this.sellBox();
    if (x >= b.x - 6 && y >= b.y - 8 && y <= b.y + b.h + 8) return SELL;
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

  // ---- 入力 ----
  private down(e: PointerEvent): void {
    const { x, y } = this.toLogical(e);
    const o = this.pick(x, y);
    if (!o) return;
    this.press = { obj: o, x0: x, y0: y, x, y, dragging: false, repeats: 0 };
    this.hover(o);
    this.canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
    // 長押しで連続強化
    this.holdTimer = window.setTimeout(() => {
      this.repeatTimer = window.setInterval(() => {
        const p = this.press;
        if (!p || p.dragging) return this.stopHold();
        p.repeats++;
        if (!this.tryUpgrade(p.obj)) this.stopHold();
      }, HOLD_REPEAT);
    }, HOLD_DELAY);
  }

  private move(e: PointerEvent): void {
    const { x, y } = this.toLogical(e);
    const p = this.press;
    if (!p) {
      this.hover(this.pick(x, y));
      return;
    }
    p.x = x;
    p.y = y;
    if (!p.dragging && Math.hypot(x - p.x0, y - p.y0) > DRAG_START && p.repeats === 0) {
      p.dragging = true;
      this.stopHold();
    }
    if (p.dragging) {
      this.hoverSlot = this.dropTarget(x, y);
      this.kick();
    }
  }

  private up(e: PointerEvent): void {
    const p = this.press;
    if (!p) return;
    this.stopHold();
    this.press = null;
    const { x, y } = this.toLogical(e);
    if (p.dragging) {
      const to = this.dropTarget(x, y);
      this.hoverSlot = -2;
      if (to === SELL) {
        this.sell(p.obj);
      } else if (to !== -2 && to !== p.obj.slot && moveObject(this.run, p.obj.id, to).ok) {
        this.on.moved();
        if (to === STORAGE || this.logicalHeight() !== this.height) this.refit();
      }
    } else if (p.repeats === 0) {
      this.tryUpgrade(p.obj);
    }
    this.kick();
  }

  /** CR-014: 売却して「+$○」を出す */
  private sell(o: ObjectInstance): void {
    const got = this.on.sell(o);
    if (got === null) return;
    const b = this.sellBox();
    this.pops.push({
      x: b.x + b.w / 2,
      y: b.y - 6,
      text: `+$${got.toLocaleString()}`,
      color: "#86efac",
      life: 1,
      size: 20,
    });
    this.selected = null;
    this.on.select(null);
    if (this.logicalHeight() !== this.height) this.refit();
  }

  private cancel(): void {
    this.stopHold();
    this.press = null;
    this.hoverSlot = -2;
    this.kick();
  }

  private stopHold(): void {
    window.clearTimeout(this.holdTimer);
    window.clearInterval(this.repeatTimer);
  }

  /** 倉庫の行数が変わったら同じ枠内で描き直す */
  private refit(): void {
    const box = this.canvas.parentElement;
    if (!box) return;
    this.fit(box.clientWidth, Number.parseFloat(this.canvas.dataset.maxh ?? "9999"));
  }

  private hover(o: ObjectInstance | null): void {
    if (o === this.selected) return;
    this.selected = o;
    this.on.select(o);
    this.kick();
  }

  /** 強化を試み、演出を出す。成功したら true */
  tryUpgrade(o: ObjectInstance): boolean {
    const cost = objectUpgradeCost(this.run, o);
    const res = this.on.upgrade(o);
    const p = this.posOf(o);
    if (res.ok) {
      this.pulse.set(o.id, 1);
      this.pops.push({ x: p.x, y: p.y - 26, text: `Lv${o.level}`, color: "#fde047", life: 0.8, size: 22 });
      this.pops.push({
        x: p.x + 20,
        y: p.y + 6,
        text: `-$${cost.toLocaleString()}`,
        color: "#fca5a5",
        life: 0.8,
        size: 13,
      });
    } else {
      this.shake.set(o.id, 0.3);
      const msg = o.level >= MAX_LEVEL ? "MAX" : t("ed.short");
      this.pops.push({ x: p.x, y: p.y - 24, text: msg, color: "#fca5a5", life: 0.6, size: 16 });
    }
    this.on.select(o);
    this.kick();
    return res.ok;
  }

  // ---- 描画（演出がある間だけ回す） ----
  private kick(): void {
    if (this.animating) return;
    this.animating = true;
    this.last = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  private loop(now: number): void {
    if (!this.canvas.isConnected) {
      this.animating = false;
      this.stopHold();
      return;
    }
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    for (const [id, v] of this.pulse)
      v - dt * 4 <= 0 ? this.pulse.delete(id) : this.pulse.set(id, v - dt * 4);
    for (const [id, v] of this.shake) v - dt <= 0 ? this.shake.delete(id) : this.shake.set(id, v - dt);
    for (const p of this.pops) {
      p.life -= dt;
      p.y -= 50 * dt;
    }
    this.pops = this.pops.filter((p) => p.life > 0);
    this.draw();
    if (this.pulse.size || this.shake.size || this.pops.length || this.press) {
      requestAnimationFrame((t) => this.loop(t));
    } else {
      this.animating = false;
    }
  }

  draw(): void {
    const c = this.ctx;
    c.clearRect(0, 0, W, this.height);
    // 盤面
    c.save();
    // CR-021: ほぼ黒だと暗い色の物が沈むので、一段明るい紺のグラデーションにする
    const bg = c.createLinearGradient(0, 0, 0, BOARD_H);
    bg.addColorStop(0, "#1e2a50");
    bg.addColorStop(1, "#121a36");
    c.fillStyle = bg;
    c.fillRect(0, 0, W, BOARD_H);
    c.strokeStyle = "rgba(103, 232, 249, 0.8)";
    c.lineWidth = 3;
    c.beginPath();
    c.arc(ARC.cx, ARC.cy - TOP, ARC.r, Math.PI, Math.PI * 2);
    c.moveTo(6, ARC.cy - TOP);
    c.lineTo(6, BOARD_H);
    c.moveTo(474, ARC.cy - TOP);
    c.lineTo(474, BOARD_H);
    c.stroke();
    c.restore();
    const dragging = this.press?.dragging ? this.press : null;
    const blink = 0.5 + 0.5 * Math.sin(performance.now() / 160);
    // スロット（CR-021: 空きは明るい点線。ドラッグ中は置ける先を全部光らせる）
    const used = new Set(this.run.objects.filter((o) => o.slot !== STORAGE).map((o) => o.slot));
    SLOTS.forEach((_, i) => {
      const p = this.slotPos(i);
      c.save();
      const hover = dragging && this.hoverSlot === i;
      const own = dragging?.obj.slot === i;
      if (hover) {
        c.fillStyle = "rgba(253, 224, 71, 0.25)";
        c.strokeStyle = "#fde047";
        c.lineWidth = 4;
        c.beginPath();
        c.arc(p.x, p.y, 28, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      } else if (dragging && !own) {
        // 空き＝水色（ここに置ける）、物がある＝紫（入れ替え）
        const swap = used.has(i);
        c.strokeStyle = swap
          ? `rgba(196, 181, 253, ${0.55 + 0.35 * blink})`
          : `rgba(103, 232, 249, ${0.6 + 0.4 * blink})`;
        c.fillStyle = swap ? "rgba(167, 139, 250, 0.12)" : "rgba(103, 232, 249, 0.14)";
        c.lineWidth = 2.5;
        c.beginPath();
        c.arc(p.x, p.y, swap ? 24 : 18, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      } else if (!used.has(i) || own) {
        c.strokeStyle = "rgba(226, 232, 240, 0.55)";
        c.lineWidth = 1.5;
        c.setLineDash([3, 4]);
        c.beginPath();
        c.arc(p.x, p.y, 16, 0, Math.PI * 2);
        c.stroke();
      }
      c.restore();
    });
    // 倉庫
    const tt = this.trayTop();
    c.save();
    const trayHover = dragging && this.hoverSlot === STORAGE;
    c.fillStyle = trayHover ? "rgba(253, 224, 71, 0.2)" : "#241c48";
    c.strokeStyle = trayHover
      ? "#fde047"
      : dragging && dragging.obj.slot !== STORAGE
        ? `rgba(103, 232, 249, ${0.6 + 0.4 * blink})`
        : "rgba(167, 139, 250, 0.75)";
    c.lineWidth = trayHover ? 4 : 2;
    c.beginPath();
    c.roundRect(4, tt, W - 8, this.height - tt - 4, 12);
    c.fill();
    c.stroke();
    c.fillStyle = "#ede9fe";
    c.font = "800 20px system-ui, sans-serif";
    c.textBaseline = "middle";
    c.fillText(t("ed.storage", { n: stored(this.run).length }), 16, tt + TRAY_PAD / 2 + 1);
    c.restore();
    this.drawSellBox(dragging ? dragging.obj : null);
    // オブジェクト
    for (const o of this.run.objects) {
      if (dragging?.obj === o) continue;
      const p = this.posOf(o);
      const sh = this.shake.get(o.id) ?? 0;
      const x = p.x + (sh > 0 ? Math.sin(sh * 80) * 4 : 0);
      const dim = this.dimmed?.(o) ?? false;
      c.save();
      if (dim) c.globalAlpha = 0.25;
      // CR-021: 台座の円で背景から浮かせる
      c.save();
      c.fillStyle = "rgba(255, 255, 255, 0.10)";
      c.beginPath();
      c.arc(x, p.y, CATALOG[o.kind].radius + 6, 0, Math.PI * 2);
      c.fill();
      c.restore();
      if (o === this.selected) {
        c.save();
        c.strokeStyle = "#fff";
        c.lineWidth = 2;
        c.setLineDash([4, 3]);
        c.beginPath();
        c.arc(x, p.y, CATALOG[o.kind].radius + 9, 0, Math.PI * 2);
        c.stroke();
        c.restore();
      }
      // Lv はエディタ側で大きく描く（drawObject の小さな印は使わない。CR-012）
      drawObject(c, o.kind, 1, x, p.y, this.pulse.get(o.id) ?? 0, 0, o.sockets);
      this.levelTag(o, x, p.y);
      this.badge(o, x, p.y);
      c.restore();
    }
    if (dragging) this.drawDragging(dragging, blink);
    // ポップ
    c.save();
    c.textAlign = "center";
    c.textBaseline = "middle";
    for (const p of this.pops) {
      c.globalAlpha = Math.min(1, p.life / 0.3);
      c.font = `900 ${p.size}px system-ui, sans-serif`;
      c.lineWidth = 4;
      c.strokeStyle = "rgba(0,0,0,0.75)";
      c.strokeText(p.text, p.x, p.y);
      c.fillStyle = p.color;
      c.fillText(p.text, p.x, p.y);
    }
    c.restore();
  }

  /** CR-021: ドラッグ中の物（元の場所の残像・1.3 倍＋光の輪）と、上端の「どうなるか」の帯 */
  private drawDragging(d: Press, blink: number): void {
    const c = this.ctx;
    const o = d.obj;
    const r = CATALOG[o.kind].radius;
    const from = this.posOf(o);
    c.save();
    c.globalAlpha = 0.3;
    drawObject(c, o.kind, 1, from.x, from.y, 0, 0, o.sockets);
    c.globalAlpha = 1;
    c.strokeStyle = "rgba(255, 255, 255, 0.6)";
    c.lineWidth = 1.5;
    c.setLineDash([4, 4]);
    c.beginPath();
    c.arc(from.x, from.y, r + 8, 0, Math.PI * 2);
    c.stroke();
    c.restore();
    c.save();
    c.shadowColor = "rgba(255, 255, 255, 0.9)";
    c.shadowBlur = 18;
    c.fillStyle = "rgba(255, 255, 255, 0.22)";
    c.strokeStyle = `rgba(255, 255, 255, ${0.75 + 0.25 * blink})`;
    c.lineWidth = 3;
    c.beginPath();
    c.arc(d.x, d.y, r * 1.3 + 10, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.restore();
    c.save();
    c.translate(d.x, d.y);
    c.scale(1.3, 1.3);
    drawObject(c, o.kind, 1, 0, 0, 0.3, 0, o.sockets);
    c.restore();
    // 結果の帯（指で隠れない盤面の上端）
    const hov = this.hoverSlot;
    const used = new Set(this.run.objects.filter((x) => x.slot !== STORAGE).map((x) => x.slot));
    let label = t("ed.revert");
    let color = "#e2e8f0";
    if (hov === SELL) {
      label = t("ed.sell", { v: `$${sellValue(o).toLocaleString()}` });
      color = "#fca5a5";
    } else if (hov === STORAGE && o.slot !== STORAGE) {
      label = t("ed.toStorage");
      color = "#67e8f9";
    } else if (hov >= 0 && hov !== o.slot) {
      label = used.has(hov) ? t("ed.swap") : t("ed.place");
      color = used.has(hov) ? "#c4b5fd" : "#fde047";
    }
    c.save();
    c.font = "900 24px system-ui, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    const w = c.measureText(label).width + 36;
    c.fillStyle = "rgba(2, 6, 23, 0.85)";
    c.strokeStyle = color;
    c.lineWidth = 2.5;
    c.beginPath();
    c.roundRect(W / 2 - w / 2, 8, w, 40, 20);
    c.fill();
    c.stroke();
    c.fillStyle = color;
    c.fillText(label, W / 2, 29);
    c.restore();
  }

  /** Lv の札（オブジェクトの上。Lv1 は出さない、MAX は金色） */
  private levelTag(o: ObjectInstance, x: number, y: number): void {
    if (o.level <= 1) return;
    const c = this.ctx;
    const r = CATALOG[o.kind].radius;
    const max = o.level >= MAX_LEVEL;
    const label = max ? "MAX" : `Lv${o.level}`;
    c.save();
    c.font = "900 15px system-ui, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    const w = c.measureText(label).width + 12;
    // 倉庫の中では見出しや隣に重ならないよう、オブジェクトの上端に重ねる
    const cx = x;
    const cy = o.slot === STORAGE ? y - 15 : y - r - 13;
    c.fillStyle = max ? "#fde047" : "#f8fafc";
    c.strokeStyle = "rgba(2, 6, 23, 0.9)";
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(cx - w / 2, cy - 10, w, 20, 10);
    c.fill();
    c.stroke();
    c.fillStyle = max ? "#422006" : "#0f172a";
    c.fillText(label, cx, cy + 1);
    c.restore();
  }

  /** CR-014: 売却箱。ドラッグ中に上へ来たら赤く光らせて戻る額を出す */
  private drawSellBox(dragObj: ObjectInstance | null): void {
    const c = this.ctx;
    const b = this.sellBox();
    const on = dragObj !== null && this.hoverSlot === SELL;
    c.save();
    c.fillStyle = on
      ? "rgba(239, 68, 68, 0.55)"
      : dragObj
        ? "rgba(239, 68, 68, 0.3)"
        : "rgba(239, 68, 68, 0.18)";
    c.strokeStyle = on ? "#fecaca" : dragObj ? "#f87171" : "rgba(248, 113, 113, 0.85)";
    c.lineWidth = on ? 4 : dragObj ? 3 : 2;
    c.setLineDash(on || dragObj ? [] : [4, 3]);
    c.beginPath();
    c.roundRect(b.x, b.y, b.w, b.h, 8);
    c.fill();
    c.stroke();
    c.textAlign = "center";
    c.textBaseline = "middle";
    const cx = b.x + b.w / 2;
    // CR-021: スマホで読める大きさに（幅に収まらなければ縮める）
    const fitText = (text: string, px: number) => {
      c.font = `900 ${px}px system-ui, sans-serif`;
      const tw = c.measureText(text).width;
      if (tw > b.w - 6) c.font = `900 ${Math.floor((px * (b.w - 6)) / tw)}px system-ui, sans-serif`;
    };
    c.fillStyle = "#fee2e2";
    fitText(t("ed.sellBox"), 18);
    c.fillText(t("ed.sellBox"), cx, b.y + b.h * 0.32);
    const sub = dragObj ? `+$${sellValue(dragObj).toLocaleString()}` : "70%";
    fitText(sub, 16);
    c.fillStyle = on ? "#bbf7d0" : "#fecaca";
    c.fillText(sub, cx, b.y + b.h * 0.74);
    c.restore();
  }

  /** 強化できるオブジェクトに付ける「▲」の印 */
  private badge(o: ObjectInstance, x: number, y: number): void {
    if (o.level >= MAX_LEVEL) return;
    const afford = this.run.money >= objectUpgradeCost(this.run, o);
    if (!afford) return;
    const c = this.ctx;
    const r = CATALOG[o.kind].radius;
    c.save();
    const bx = x + Math.max(r * 0.8, 12);
    const by = y + Math.max(r * 0.8, 12);
    c.fillStyle = "#22c55e";
    c.strokeStyle = "#f0fdf4";
    c.lineWidth = 2;
    c.beginPath();
    c.arc(bx, by, 10, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#052e16";
    c.font = "900 13px system-ui, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("▲", bx, by + 0.5);
    c.restore();
  }
}
