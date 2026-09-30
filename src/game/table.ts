// 盤面ジオメトリ（論理座標 480×820）
export const W = 480;
export const H = 820;
export const BALL_R = 9;
export const FIELD_CX = 221;
export const ARC = { cx: 240, cy: 240, r: 234 };
export const LANE_X = 436;
export const PLUNGER_POS = { x: 455, y: 785 };
export const DRAIN_Y = H + 30;

export interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number;
  e: number;
  /** >0 ならキッカー（スリングショット） */
  kick?: number;
}

function wall(ax: number, ay: number, bx: number, by: number, e = 0.45, r = 3): Seg {
  return { ax, ay, bx, by, r, e };
}

export function buildWalls(): Seg[] {
  const segs: Seg[] = [];
  const n = 36;
  for (let i = 0; i < n; i++) {
    const a0 = Math.PI + (Math.PI * i) / n;
    const a1 = Math.PI + (Math.PI * (i + 1)) / n;
    segs.push(
      wall(
        ARC.cx + ARC.r * Math.cos(a0),
        ARC.cy + ARC.r * Math.sin(a0),
        ARC.cx + ARC.r * Math.cos(a1),
        ARC.cy + ARC.r * Math.sin(a1),
        0.3,
      ),
    );
  }
  const L = 6;
  const R = 474;
  segs.push(wall(L, ARC.cy, L, 600));
  segs.push(wall(R, ARC.cy, R, H));
  segs.push(wall(LANE_X, 250, LANE_X, H));
  segs.push(wall(LANE_X, 795, R, 795, 0.1));
  // 上部デフレクター（壁沿いに滑り落ちるボールを盤面中央へ弾く）
  segs.push({ ax: L, ay: 285, bx: 52, by: 322, r: 4, e: 0.7, kick: 360 });
  segs.push({ ax: LANE_X, ay: 285, bx: LANE_X - 46, by: 322, r: 4, e: 0.7, kick: 360 });
  // インレーンガイド（終端はフリッパー上面につなぐ。段差があるとボールが止まる）
  segs.push(wall(L, 600, 131, 697));
  segs.push(wall(LANE_X, 600, 2 * FIELD_CX - 131, 697));
  // スリングショット（左右対称）。ガイドから浮かせてボールが通れるインレーン通路を残す
  const sling = (m: (x: number) => number) => {
    const A = { x: m(67), y: 540 };
    const B = { x: m(67), y: 606 };
    const C = { x: m(118), y: 648 };
    segs.push(wall(A.x, A.y, B.x, B.y, 0.4, 4));
    segs.push(wall(B.x, B.y, C.x, C.y, 0.4, 4));
    segs.push({ ax: A.x, ay: A.y, bx: C.x, by: C.y, r: 4, e: 0.6, kick: 520 });
  };
  sling((x) => x);
  sling((x) => 2 * FIELD_CX - x);
  return segs;
}

export interface FlipperDef {
  side: "L" | "R";
  px: number;
  py: number;
  len: number;
  r: number;
  rest: number;
  up: number;
}

export const FLIPPERS: FlipperDef[] = [
  { side: "L", px: 138, py: 712, len: 66, r: 8, rest: 0.5, up: -0.45 },
  { side: "R", px: 2 * FIELD_CX - 138, py: 712, len: 66, r: 8, rest: Math.PI - 0.5, up: Math.PI + 0.45 },
];

/** オブジェクト配置スロット。配置優先順（中央寄り）に並べ替え済み */
export function buildSlots(): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const rows = [130, 200, 270, 340, 410, 480];
  rows.forEach((y, ri) => {
    const xs = ri % 2 === 0 ? [61, 141, 221, 301, 381] : [101, 181, 261, 341];
    for (const x of xs) {
      const d = Math.hypot(x - ARC.cx, y - ARC.cy);
      if (y < ARC.cy && d > ARC.r - 50) continue; // アーチに近すぎる所は捨てる
      out.push({ x, y });
    }
  });
  out.sort((a, b) => Math.hypot(a.x - FIELD_CX, a.y - 300) - Math.hypot(b.x - FIELD_CX, b.y - 300));
  return out;
}

export const SLOTS = buildSlots();
