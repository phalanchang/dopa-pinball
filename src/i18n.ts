// Palcade の翻訳器（palcade.i18n.create の結果）を、ゲームのどこからでも t() で使えるようにする
import type { MessageKey } from "./messages";

export interface Text {
  readonly locale: string;
  t(key: string, params?: Record<string, string | number>): string;
  setLocale(locale: string): void | Promise<void>;
  onChange(fn: () => void): () => void;
}

let text: Text | null = null;

/** 起動時（main.ts）に一度だけ呼ぶ。テストでは tests/setup.ts が日本語の簡易版を入れる */
export function installText(x: Text): void {
  text = x;
}

export function getText(): Text {
  if (!text) throw new Error("i18n is not ready");
  return text;
}

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  return getText().t(key, params);
}

export function locale(): string {
  return getText().locale;
}
