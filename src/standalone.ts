// CR-032: Palcade の外（Cloudflare Pages・本番 Workers・開発サーバー）で起動するための、Palcade SDK と同じ形の代わり。
// Palcade.init() が失敗したとき（Palcade のページの中ではない・SDK が読めない）に main.ts が使う。
//  - 翻訳: 同梱の辞書を直接引く（最初は日本語。切り替えた言語は localStorage に覚える）
//  - 保存: localStorage。Palcade 前の版のキー（例 `dopa-pinball-best:v2`）のまま読み書きする
//  - ランキング・開始/終了通知・分析: 使わない（何もしない）
import { norm } from "./storage";

export const LOCALE_KEY = "dopa-pinball-locale";

type Messages = Record<string, Record<string, string>>;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** 最初の言語: 前に選んだ言語 → 日本語（Palcade 前の Pages と同じ。英語は右上のトグルで切り替える） */
export function initialLocale(messages: Messages, saved: string | null): string {
  if (saved && messages[saved]) return saved;
  return messages.ja ? "ja" : Object.keys(messages)[0];
}

export function createLocalText(messages: Messages, locale: string) {
  let current = locale;
  const listeners = new Set<() => void>();
  return {
    get locale() {
      return current;
    },
    t(key: string, params?: Record<string, string | number>): string {
      const raw = messages[current]?.[key] ?? messages.ja?.[key] ?? key;
      return raw.replace(/\{(\w+)\}/g, (m, k: string) => (params && k in params ? String(params[k]) : m));
    },
    setLocale(next: string): void {
      if (!messages[next] || next === current) return;
      current = next;
      try {
        storage()?.setItem(LOCALE_KEY, next);
      } catch {
        // 覚えられなくても切り替えはする
      }
      for (const fn of listeners) fn();
    },
    onChange(fn: () => void): () => void {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/**
 * localStorage を Palcade の save と同じ形で使う。
 * storage.ts はキーを英数字と - _ に直して渡してくるので、元のキー（`:` を含む）に戻して読み書きする
 */
export function createLocalSave(keys: readonly string[], store: Storage | null = storage()) {
  const original = new Map(keys.map((k) => [norm(k), k]));
  const real = (key: string): string => original.get(key) ?? key;
  return {
    async get(key: string): Promise<unknown> {
      try {
        const raw = store?.getItem(real(key));
        return raw == null ? null : JSON.parse(raw);
      } catch {
        return null;
      }
    },
    async set(key: string, value: unknown): Promise<unknown> {
      try {
        store?.setItem(real(key), JSON.stringify(value));
      } catch {
        // 保存できなくてもゲームは続ける
      }
      return undefined;
    },
  };
}

/** Palcade の外で使う代わり（main.ts が使う分だけ） */
export function createStandalone(keys: readonly string[]): PalcadeApi {
  const noop = async (): Promise<undefined> => undefined;
  return {
    ready: noop,
    player: { id: "" },
    i18n: {
      create: async ({ messages }) => {
        let saved: string | null = null;
        try {
          saved = storage()?.getItem(LOCALE_KEY) ?? null;
        } catch {
          saved = null;
        }
        return createLocalText(messages, initialLocale(messages, saved));
      },
    },
    gameservice: {
      start: noop,
      finish: noop,
      save: createLocalSave(keys),
      scores: {
        submit: noop,
        top: async () => [],
      },
    },
    world: { analytics: { logOnboardingFunnelStep: () => undefined } },
  };
}

/** Palcade の中なら Palcade を、外なら代わりを返す */
export async function initPalcade(keys: readonly string[]): Promise<{ api: PalcadeApi; host: boolean }> {
  try {
    if (typeof Palcade === "undefined") throw new Error("Palcade SDK is not loaded");
    return { api: await Palcade.init({ startScreen: true }), host: true };
  } catch (e) {
    console.info("Palcade の外なので、ローカルの保存と辞書で動かします", e);
    return { api: createStandalone(keys), host: false };
  }
}
