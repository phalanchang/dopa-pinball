// CR-017 / DAT-006 ゲームの版。クラシック（/classic/）は凍結ビルドなのでこのファイルを持たない
export type GameVersion = "classic" | "v2";

export const VERSION: GameVersion = "v2";

export const VERSION_LABEL: Record<GameVersion, string> = {
  classic: "クラシック（今までの版）",
  v2: "新バージョン",
};

/**
 * クラシックの配信パス（このページからの相対）。
 * Palcade 用ビルドは play/classic/ に置く（scripts/build-palcade.mjs）。通常ビルド（Pages・Workers）は /classic/（CR-032）
 */
export const CLASSIC_PATH = __PALCADE_BUILD__ ? "./play/classic/index.html" : "./classic/";

/** 版ごとに分けた localStorage のキー（例: `dopa-pinball-best:v2`） */
export function storageKey(name: string, version: GameVersion = VERSION): string {
  return `dopa-pinball-${name}:${version}`;
}
