import { t } from "../i18n";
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
    get name() {
      return t("char.mike.name");
    },
    get title() {
      return t("char.mike.title");
    },
    color: "#fb923c",
    palette: { body: "#fbbf24", face: "#fcd34d", stripe: "#d97706", ear: "#fda4af", ink: "#1e293b" },
    get passive() {
      return t("char.mike.passive");
    },
    get skillName() {
      return t("char.mike.skillName");
    },
    get skillDesc() {
      return t("char.mike.skillDesc");
    },
    skillCharge: 25,
    skillDuration: 8,
    get line() {
      return t("char.mike.line");
    },
  },
  kuro: {
    id: "kuro",
    get name() {
      return t("char.kuro.name");
    },
    get title() {
      return t("char.kuro.title");
    },
    color: "#a78bfa",
    palette: { body: "#27272a", face: "#3f3f46", stripe: "#18181b", ear: "#f9a8d4", ink: "#fde047" },
    get passive() {
      return t("char.kuro.passive");
    },
    get skillName() {
      return t("char.kuro.skillName");
    },
    get skillDesc() {
      return t("char.kuro.skillDesc");
    },
    skillCharge: 22,
    skillDuration: 0,
    get line() {
      return t("char.kuro.line");
    },
  },
  shiro: {
    id: "shiro",
    get name() {
      return t("char.shiro.name");
    },
    get title() {
      return t("char.shiro.title");
    },
    color: "#facc15",
    palette: { body: "#f8fafc", face: "#ffffff", stripe: "#e2e8f0", ear: "#fecdd3", ink: "#1e293b" },
    get passive() {
      return t("char.shiro.passive");
    },
    get skillName() {
      return t("char.shiro.skillName");
    },
    get skillDesc() {
      return t("char.shiro.skillDesc");
    },
    skillCharge: 30,
    skillDuration: 8,
    get line() {
      return t("char.shiro.line");
    },
  },
  tora: {
    id: "tora",
    get name() {
      return t("char.tora.name");
    },
    get title() {
      return t("char.tora.title");
    },
    color: "#f87171",
    palette: { body: "#f97316", face: "#fb923c", stripe: "#7c2d12", ear: "#fda4af", ink: "#1e293b" },
    get passive() {
      return t("char.tora.passive");
    },
    get skillName() {
      return t("char.tora.skillName");
    },
    get skillDesc() {
      return t("char.tora.skillDesc");
    },
    skillCharge: 28,
    skillDuration: 0,
    get line() {
      return t("char.tora.line");
    },
  },
};

export const CHARACTER_IDS = Object.keys(CHARACTERS) as CharacterId[];
