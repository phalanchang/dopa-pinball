// FNC-001 衝突の基本演算（円 vs カプセル線分 / 円 vs 円）

export interface Contact {
  /** ボールを押し出す向き（単位ベクトル） */
  nx: number;
  ny: number;
  /** めり込み量 */
  depth: number;
  /** 接触点（表面側） */
  cx: number;
  cy: number;
}

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

export function closestOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { x: number; y: number; t: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return { x: ax + dx * t, y: ay + dy * t, t };
}

export function circleVsCapsule(
  b: Body,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  sr: number,
): Contact | null {
  const c = closestOnSegment(b.x, b.y, ax, ay, bx, by);
  return circleVsPoint(b, c.x, c.y, sr);
}

export function circleVsPoint(b: Body, px: number, py: number, pr: number): Contact | null {
  const dx = b.x - px;
  const dy = b.y - py;
  const d2 = dx * dx + dy * dy;
  const rr = b.r + pr;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2);
  const nx = d > 1e-6 ? dx / d : 0;
  const ny = d > 1e-6 ? dy / d : -1;
  return { nx, ny, depth: rr - d, cx: px + nx * pr, cy: py + ny * pr };
}

/**
 * 接触を解決する。表面速度 (svx, svy) を持つ面（フリッパー）にも対応。
 * @returns 衝突前の法線方向の相対速度の大きさ（>0 なら衝突した）
 */
export function resolve(b: Body, c: Contact, e: number, svx = 0, svy = 0, friction = 0.02): number {
  b.x += c.nx * c.depth;
  b.y += c.ny * c.depth;
  const rvx = b.vx - svx;
  const rvy = b.vy - svy;
  const vn = rvx * c.nx + rvy * c.ny;
  if (vn >= 0) return 0;
  const tx = -c.ny;
  const ty = c.nx;
  const vt = rvx * tx + rvy * ty;
  const nvn = -vn * e;
  const nvt = vt * (1 - friction);
  b.vx = svx + c.nx * nvn + tx * nvt;
  b.vy = svy + c.ny * nvn + ty * nvt;
  return -vn;
}

/** 法線方向の速度が最低 kick になるよう加速する（バンパー・スリングショット） */
export function applyKick(b: Body, c: Contact, kick: number): void {
  const vn = b.vx * c.nx + b.vy * c.ny;
  if (vn < kick) {
    b.vx += c.nx * (kick - vn);
    b.vy += c.ny * (kick - vn);
  }
}
