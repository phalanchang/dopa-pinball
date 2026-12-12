// CR-016 / DAT-005 追加スキル（スキルスロット）のカタログと式（純関数）
import { t } from "../i18n";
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
    get name() {
      return t("sub.minifever.name");
    },
    icon: "🔥",
    color: "#fb923c",
    type: "link",
    price: 10,
    describe: (lv) => t("sub.minifever.desc", { d: SUB_SKILL_DURATION, m: subFeverMult(lv) }),
  },
  shower: {
    kind: "shower",
    get name() {
      return t("sub.shower.name");
    },
    icon: "🌧",
    color: "#a78bfa",
    type: "link",
    price: 10,
    describe: (lv) => t("sub.shower.desc", { n: showerBalls(lv) }),
  },
  koban: {
    kind: "koban",
    get name() {
      return t("sub.koban.name");
    },
    icon: "🪙",
    color: "#facc15",
    type: "link",
    price: 12,
    describe: (lv) => t("sub.koban.desc", { d: SUB_SKILL_DURATION, p: Math.round(kobanChance(lv) * 100) }),
  },
  thunder: {
    kind: "thunder",
    get name() {
      return t("sub.thunder.name");
    },
    icon: "⚡",
    color: "#fca5a5",
    type: "link",
    price: 10,
    describe: (lv) => t("sub.thunder.desc", { n: thunderCount(lv) }),
  },
  quick: {
    kind: "quick",
    get name() {
      return t("sub.quick.name");
    },
    icon: "⏩",
    color: "#67e8f9",
    type: "always",
    price: 8,
    describe: (lv) => t("sub.quick.desc", { p: Math.round((quickRate(lv) - 1) * 100) }),
  },
  longer: {
    kind: "longer",
    get name() {
      return t("sub.longer.name");
    },
    icon: "⏳",
    color: "#6ee7b7",
    type: "always",
    price: 8,
    describe: (lv) => t("sub.longer.desc", { s: longerSec(lv) }),
  },
};

export const SUB_SKILL_KINDS = Object.keys(SUB_SKILLS) as SubSkillKind[];

export function subLevel(list: SubSkill[], kind: SubSkillKind): number {
  return list.find((s) => s.kind === kind)?.level ?? 0;
}
