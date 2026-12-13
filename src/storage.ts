// ブラウザの localStorage の代わり（Palcade のサンドボックスでは使えない）。
// 起動時に palcade.gameservice.save から読み込んでメモリに置き、同期で読み書きできるようにする。書き込みは裏で保存する
type SaveApi = {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<unknown>;
};

const cache = new Map<string, unknown>();
let api: SaveApi | null = null;

/** Palcade の保存に使えるキー（英数字と - _ だけにする） */
export const norm = (key: string): string => key.replace(/[^\w-]/g, "_");

export async function initStorage(
  save: SaveApi,
  keys: string[],
  legacy: Record<string, string> = {},
): Promise<void> {
  api = save;
  for (const key of keys) {
    const v = await save.get(norm(key));
    if (v !== null && v !== undefined) {
      cache.set(norm(key), v);
    } else if (legacy[key]) {
      // 前の保存キーに値があれば引き継ぐ（次に記録が更新されたとき新しいキーに保存される）
      const old = await save.get(norm(legacy[key]));
      if (old !== null && old !== undefined) cache.set(norm(key), old);
    }
  }
}

export function loadJson<T>(key: string): T | null {
  const v = cache.get(norm(key));
  return v === undefined ? null : (v as T);
}

export function saveJson(key: string, value: unknown): void {
  cache.set(norm(key), value);
  void api?.set(norm(key), value).catch(() => {
    // 保存できなくてもゲームは続ける
  });
}
