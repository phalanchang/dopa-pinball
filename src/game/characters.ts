// CR-006 / DAT-003 プレイヤーキャラクター（パッシブ＋アクティブスキル）
export type CharacterId = "mike" | "kuro" | "shiro" | "tora";

export interface Palette {
  body: string;
  face: string;
  stripe: string;
  ear: string;
  /** 顔パーツ（目・口）の色。黒猫は明るくする */
  ink: string;
}

export interface CharacterDef {
  id: CharacterId;
  name: string;
  title: string;
  color: string;
  palette: Palette;
  passive: string;
  skillName: string;
  skillDesc: string;
  /** スキルがたまるまでの秒数 */
  skillCharge: number;
  /** 効果時間（瞬間系は 0） */
  skillDuration: number;
  line: string;
}

export const CHARACTERS: Record<CharacterId, CharacterDef> = {
  mike: {
    id: "mike",
    name: "ミケ",
    title: "フィーバー型",
    color: "#fb923c",
    palette: { body: "#fbbf24", face: "#fcd34d", stripe: "#d97706", ear: "#fda4af", ink: "#1e293b" },
    passive: "コインバンパーのお金 +1",
    skillName: "フィーバー",
    skillDesc: "8 秒間、すべての得点 ×3",
    skillCharge: 25,
    skillDuration: 8,
    line: "フィーバーで稼ぐにゃ！",
  },
  kuro: {
    id: "kuro",
    name: "クロ",
    title: "マルチボール型",
    color: "#a78bfa",
    palette: { body: "#27272a", face: "#3f3f46", stripe: "#18181b", ear: "#f9a8d4", ink: "#fde047" },
    passive: "分裂の再発動が 2 倍速い",
    skillName: "ねこだまし",
    skillDesc: "上からボールを 8 個降らせる",
    skillCharge: 22,
    skillDuration: 0,
    line: "ボールまみれにしてやるにゃ",
  },
  shiro: {
    id: "shiro",
    name: "シロ",
    title: "お金持ち型",
    color: "#facc15",
    palette: { body: "#f8fafc", face: "#ffffff", stripe: "#e2e8f0", ear: "#fecdd3", ink: "#1e293b" },
    passive: "ショップ価格 20% 引き・利子の上限 +5",
    skillName: "ゴールドラッシュ",
    skillDesc: "8 秒間、ヒットごとに +$1",
    skillCharge: 30,
    skillDuration: 8,
    line: "お金はいくらあってもいいにゃ",
  },
  tora: {
    id: "tora",
    name: "トラ",
    title: "爆発型",
    color: "#f87171",
    palette: { body: "#f97316", face: "#fb923c", stripe: "#7c2d12", ear: "#fda4af", ink: "#1e293b" },
    passive: "ボムの範囲 1.5 倍",
    skillName: "メテオ",
    skillDesc: "盤上のオブジェクトをすべて同時に発動",
    skillCharge: 28,
    skillDuration: 0,
    line: "ぜんぶ吹き飛ばすにゃ！",
  },
};

export const CHARACTER_IDS = Object.keys(CHARACTERS) as CharacterId[];
