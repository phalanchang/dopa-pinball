# Palcade への持ち込みメモ

- Palcade が開くのは最上部の `index.html`。これは **生成物**（`pnpm build:palcade` が `play/` と一緒に作る）。手で直さない。
- 元の（Vite の）ページは `app.html`。開発サーバー（`pnpm dev`、E2E）は `/` でこれを返す。
- 変更したら `pnpm build:palcade` → `index.html` と `play/` をコミットする（Palcade は静的ファイルを配るだけ）。
- Palcade SDK は `app.html` が CDN から読む。起動・言語・保存・スコア・終了は `src/main.ts`、辞書は `src/messages.ts`（ja/en 同じキー）、`src/i18n.ts` の `t()` で引く。
- 保存（ベスト記録・ランキング・初回案内）は localStorage ではなく `src/storage.ts` 経由で `palcade.gameservice.save`。
- 言語を足す・文言を変えるときは `messages.ts` の ja と en の両方を直す。単体テストは `tests/setup.ts` が日本語辞書を入れる。
- BGM は `assets/bgm.mp3`（ラボで作った曲）をページからの相対パス `./assets/bgm.mp3` で読んでループ再生（`src/audio/audio.ts`）。
- ベスト記録の保存キーは、以前の版の `best` があれば引き継ぐ（`src/storage.ts` の legacy）。
- 言語切り替えは HUD 右上のトグル（今の言語が光る）。
- クラシック版は `classic/`（凍結ビルド。手で直さない）を `pnpm build:palcade` が `play/classic/` に相対パスで置き、`scripts/classic-shim.js` で Palcade に橋渡しする（ベスト記録の保存・ランキング・開始通知）。ゲームのコードは触らない。タイトルの「クラシック版で遊ぶ」から開く。クラシック版は日本語のみ。
- 「みんなのランキング」は Palcade のスコア（1 人に最高値が 1 つ）。1 つの数値に両方の版のベストを詰める: 値 = 1e15 + 新しい版の記録 × 1e7 + クラシック版の記録、記録 = ラウンド（99 まで）× 1e5 + 累計を 100 万で切り捨てた値。式は `src/ranking.ts` と `scripts/classic-shim.js` の 2 か所にあるので、変えるときは両方そろえる。表示は上位 500 件を取って版ごとに並べ替える（人数が増えると下位が出ない）。新しい版のベストは保存キー `dopa-pinball-best_v2`、クラシック版は `classic-best` で、お互いに読み合って送る。
- 「改」（以前の公開版）の既存ランキング（ラウンド × 1e12 + 累計、1e15 未満）はクラシック版の記録として読み、保存データ `best` もクラシック版のベストとして引き継ぐ。
