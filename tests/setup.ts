// 単体テスト用: Palcade の翻訳器の代わりに日本語辞書を直接引く簡易版を入れる（本番は palcade.i18n を使う）
import { installText } from "../src/i18n";
import { ja } from "../src/messages";

installText({
  locale: "ja",
  t: (key, params) =>
    (ja as Record<string, string>)[key].replace(/\{(\w+)\}/g, (_, k: string) => String(params?.[k])),
  setLocale: () => undefined,
  onChange: () => () => undefined,
});
