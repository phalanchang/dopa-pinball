// CR-032: Palcade の外で使う代わり（翻訳・保存）
import { describe, expect, it } from "vitest";
import { createLocalSave, createLocalText, initialLocale } from "../../src/standalone";
import { norm } from "../../src/storage";

const messages = { ja: { hi: "やあ {name}", only: "日本語だけ" }, en: { hi: "Hi {name}" } };

function memStore(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init));
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
  };
}

describe("initialLocale", () => {
  it("前に選んだ言語を使う", () => {
    expect(initialLocale(messages, "en")).toBe("en");
  });
  it("選んでいなければ（辞書にない言語でも）日本語", () => {
    expect(initialLocale(messages, null)).toBe("ja");
    expect(initialLocale(messages, "fr")).toBe("ja");
  });
});

describe("createLocalText", () => {
  it("{param} を入れ、無いキーは日本語 → キー名に落とす", () => {
    const t = createLocalText(messages, "en");
    expect(t.t("hi", { name: "Kuro" })).toBe("Hi Kuro");
    expect(t.t("only")).toBe("日本語だけ");
    expect(t.t("nope")).toBe("nope");
  });
  it("切り替えると onChange が呼ばれる", () => {
    const t = createLocalText(messages, "ja");
    let n = 0;
    t.onChange(() => n++);
    t.setLocale("en");
    t.setLocale("en");
    expect(t.locale).toBe("en");
    expect(n).toBe(1);
  });
});

describe("createLocalSave", () => {
  const key = "dopa-pinball-best:v2";
  it("Palcade 前の版のキー（: 入り）のまま読み書きする", async () => {
    const store = memStore({ [key]: JSON.stringify({ round: 7, totalScore: 123 }) });
    const save = createLocalSave([key], store);
    expect(await save.get(norm(key))).toEqual({ round: 7, totalScore: 123 });
    await save.set(norm(key), { round: 8, totalScore: 1 });
    expect(JSON.parse(store.getItem(key) ?? "null")).toEqual({ round: 8, totalScore: 1 });
  });
  it("localStorage が使えなくても止まらない", async () => {
    const broken = memStore();
    broken.getItem = () => {
      throw new Error("denied");
    };
    broken.setItem = () => {
      throw new Error("denied");
    };
    const save = createLocalSave([key], broken);
    expect(await save.get(norm(key))).toBeNull();
    await expect(save.set(norm(key), 1)).resolves.toBeUndefined();
    expect(await createLocalSave([key], null).get(norm(key))).toBeNull();
  });
});
