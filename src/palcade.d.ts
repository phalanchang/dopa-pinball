// 使う分だけの Palcade SDK の型（SDK 本体は index.html が CDN から読む）
interface PalcadeApi {
  ready(): Promise<void>;
  player: { id: string; name?: string };
  i18n: {
    create(opts: { messages: Record<string, Record<string, string>> }): Promise<{
      readonly locale: string;
      t(key: string, params?: Record<string, string | number>): string;
      setLocale(locale: string): void | Promise<void>;
      onChange(fn: () => void): () => void;
    }>;
  };
  gameservice: {
    start(): Promise<unknown>;
    finish(): Promise<unknown>;
    save: { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<unknown> };
    scores: {
      submit(score: number, opts?: { order?: "asc" | "desc" }): Promise<unknown>;
      top(n?: number): Promise<unknown>;
    };
  };
  world: {
    analytics: { logOnboardingFunnelStep(step: number, name: string): void };
  };
}
declare const Palcade: { init(opts?: { startScreen?: boolean }): Promise<PalcadeApi> };

/** Palcade 用ビルド（PALCADE_BUILD=1）なら true。vite.config.ts の define で入る（CR-032） */
declare const __PALCADE_BUILD__: boolean;
