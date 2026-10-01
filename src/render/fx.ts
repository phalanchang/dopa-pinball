// FNC-005 エフェクト（パーティクル・衝撃波・浮遊テキスト・揺れ・フラッシュ・ヒットストップ）

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  gravity: number;
}

interface Ring {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  max: number;
  color: string;
  width: number;
}

interface FloatText {
  x: number;
  y: number;
  vy: number;
  text: string;
  life: number;
  max: number;
  size: number;
  color: string;
}

interface Bolt {
  pts: { x: number; y: number }[];
  life: number;
  color: string;
}

const MAX_PARTICLES = 900;

export class Fx {
  particles: Particle[] = [];
  rings: Ring[] = [];
  texts: FloatText[] = [];
  bolts: Bolt[] = [];
  shake = 0;
  flash = 0;
  flashColor = "#fff";
  hitStop = 0;
  /** 普通のヒットによるヒットストップの再発までの秒数（終盤ずっとスローになるのを防ぐ） */
  hitStopCd = 0;

  burst(x: number, y: number, color: string, count: number, speed = 260, size = 3, gravity = 400): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.9);
      const life = 0.35 + Math.random() * 0.5;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life,
        max: life,
        size: size * (0.6 + Math.random() * 0.8),
        color,
        gravity,
      });
    }
  }

  ring(x: number, y: number, color: string, maxR = 50, width = 4, life = 0.35): void {
    this.rings.push({ x, y, r: 4, maxR, life, max: life, color, width });
  }

  text(x: number, y: number, text: string, color = "#fff", size = 18): void {
    this.texts.push({ x, y, vy: -70 - size * 2, text, life: 0.9, max: 0.9, size, color });
    if (this.texts.length > 60) this.texts.shift();
  }

  bolt(x1: number, y1: number, x2: number, y2: number, color = "#67e8f9"): void {
    const pts = [{ x: x1, y: y1 }];
    const n = 8;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const j = 18 * (1 - Math.abs(0.5 - t));
      pts.push({
        x: x1 + (x2 - x1) * t + (Math.random() - 0.5) * j,
        y: y1 + (y2 - y1) * t + (Math.random() - 0.5) * j,
      });
    }
    pts.push({ x: x2, y: y2 });
    this.bolts.push({ pts, life: 0.25, color });
  }

  addShake(v: number): void {
    this.shake = Math.min(24, this.shake + v);
  }

  doFlash(v: number, color = "#fff"): void {
    this.flash = Math.max(this.flash, v);
    this.flashColor = color;
  }

  /** force=false（普通のヒット）は 0.6 秒に 1 回まで。ジャックポット・ボムなどは force=true */
  addHitStop(sec: number, force = false): void {
    if (!force) {
      if (this.hitStopCd > 0) return;
      this.hitStopCd = 0.6;
    }
    this.hitStop = Math.max(this.hitStop, sec);
  }

  update(dt: number): void {
    for (const p of this.particles) {
      p.life -= dt;
      p.vx *= 1 - 1.5 * dt;
      p.vy = p.vy * (1 - 1.5 * dt) + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const r of this.rings) {
      r.life -= dt;
      r.r = r.maxR * (1 - (r.life / r.max) ** 2);
    }
    this.rings = this.rings.filter((r) => r.life > 0);
    for (const t of this.texts) {
      t.life -= dt;
      t.y += t.vy * dt;
      t.vy *= 1 - 3 * dt;
    }
    this.texts = this.texts.filter((t) => t.life > 0);
    for (const b of this.bolts) b.life -= dt;
    this.bolts = this.bolts.filter((b) => b.life > 0);
    this.hitStopCd -= dt;
    this.shake = Math.max(0, this.shake - dt * 40);
    this.flash = Math.max(0, this.flash - dt * 3);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const p of this.particles) {
      const a = p.life / p.max;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    for (const r of this.rings) {
      ctx.globalAlpha = r.life / r.max;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const b of this.bolts) {
      ctx.globalAlpha = Math.min(1, b.life * 6);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 3;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      b.pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const t of this.texts) {
      const a = Math.min(1, t.life / t.max / 0.4);
      const pop = 1 + Math.max(0, (t.life - t.max + 0.12) / 0.12) * 0.6;
      ctx.globalAlpha = a;
      ctx.font = `900 ${Math.round(t.size * pop)}px system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(0,0,0,0.75)";
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();
  }
}
