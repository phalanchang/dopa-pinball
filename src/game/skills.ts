// CR-016 / DAT-005 追加スキル（スキルスロット）のカタログと式（純関数）
export type SubSkillKind = "minifever" | "shower" | "koban" | "thunder" | "quick" | "longer";

export interface SubSkillDef {
  kind: SubSkillKind;
  name: string;
  icon: string;
  color: string;
  /** link = メインスキルと同時に発動 / always = スロットに入っている間ずっと効く */
  type: "link" | "always";
  price: number;
  describe(level: number): string;
}

export interface SubSkill {
  kind: SubSkillKind;
  level: number;
  /** CR-014 にならい、購入＋強化に払った額の累計（入れ替え時は返金しない: QST-035） */
  spent: number;
}

export const SUB_SKILL_MAX_LEVEL = 5;
export const MAX_SKILL_SLOTS = 3;
/** 2 枠目・3 枠目の価格（QST-030） */
export const SKILL_SLOT_PRICES = [15, 30];
/** ミニフィーバー・こばんの効果時間（秒） */
export const SUB_SKILL_DURATION = 4;

export const subFeverMult = (lv: number): number => 1.25 + 0.25 * lv;
export const showerBalls = (lv: number): number => 1 + lv;
export const kobanChance = (lv: number): number => 0.2 + 0.1 * lv;
export const thunderCount = (lv: number): number => 1 + lv;
export const quickRate = (lv: number): number => 1 + 0.1 * lv;
export const longerSec = (lv: number): number => lv;

export const SUB_SKILLS: Record<SubSkillKind, SubSkillDef> = {
  minifever: {
    kind: "minifever",
    name: "ミニフィーバー",
    icon: "🔥",
    color: "#fb923c",
    type: "link",
    price: 10,
    describe: (lv) => `${SUB_SKILL_DURATION} 秒 得点 ×${subFeverMult(lv)}`,
  },
  shower: {
    kind: "shower",
    name: "ボールシャワー",
    icon: "🌧",
    color: "#a78bfa",
    type: "link",
    price: 10,
    describe: (lv) => `ボール ${showerBalls(lv)} 個`,
  },
  koban: {
    kind: "koban",
    name: "こばん",
    icon: "🪙",
    color: "#facc15",
    type: "link",
    price: 12,
    describe: (lv) => `${SUB_SKILL_DURATION} 秒 ヒット ${Math.round(kobanChance(lv) * 100)}% で +$1`,
  },
  thunder: {
    kind: "thunder",
    name: "いかずち",
    icon: "⚡",
    color: "#fca5a5",
    type: "link",
    price: 10,
    describe: (lv) => `ランダムに ${thunderCount(lv)} 個発動`,
  },
  quick: {
    kind: "quick",
    name: "はやため",
    icon: "⏩",
    color: "#67e8f9",
    type: "always",
    price: 8,
    describe: (lv) => `ゲージ速度 +${Math.round((quickRate(lv) - 1) * 100)}%`,
  },
  longer: {
    kind: "longer",
    name: "ながもち",
    icon: "⏳",
    color: "#6ee7b7",
    type: "always",
    price: 8,
    describe: (lv) => `効果時間 +${longerSec(lv)} 秒`,
  },
};

export const SUB_SKILL_KINDS = Object.keys(SUB_SKILLS) as SubSkillKind[];

export function subLevel(list: SubSkill[], kind: SubSkillKind): number {
  return list.find((s) => s.kind === kind)?.level ?? 0;
}
