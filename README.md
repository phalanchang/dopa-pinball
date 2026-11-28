# Dopa Pinball（仮称）

ボールがオブジェクトに当たるたびにポイント・お金・効果が弾け、稼いだお金で盤面を育てていく
**デッキ構築（ローグライト）× ドーパミン系** の Web ピンボール。

▶ **遊ぶ**: https://pinball-game.phalanchang.workers.dev （PC・スマホのブラウザ）

## ステータス

追加機能 7 件（ボール上限撤廃・配置 D&D・Lv30・施設・オートフリッパー・キャラ＆スキル・制限時間）を実装済み — 試遊レビュー待ち（[RRQ-003](docs/reviews/RRQ-003.md)）

## クイックスタート

```bash
# WSL で
wsl bash -lc 'source ~/.nvm/nvm.sh && cd /mnt/c/code/20261001_pinball_game && corepack pnpm install && corepack pnpm dev'
```

ブラウザで http://localhost:5173 を開く。

| 操作 | キー | タッチ |
|---|---|---|
| 発射 | Space 長押し → 離す | ボール待機中に長押し → 離す |
| 左フリッパー | ← / Z / A | 盤面の左半分 |
| 右フリッパー | → / M / D | 盤面の右半分 |
| スキル | S | スキルボタン |
| オートフリッパー ON/OFF（解放後） | F | AUTO ボタン |

女の子画像は `public/assets/heroine-<mike|kuro|shiro|tora>.png`（なければ `heroine.png`）に置くと左パネルに表示される。

## スクリプト

| コマンド | 内容 |
|---|---|
| `pnpm dev` | 開発サーバ |
| `pnpm build` | 型検査＋本番ビルド（`dist/`） |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | Biome / tsc / Vitest（コミット前に全部通す） |
| `pnpm e2e` | Playwright。証跡は `IT/evidence/<TS>/` |
| `pnpm sim` | バランス調整用の自動プレイシミュレーション（通しプレイの到達ラウンド／施設ごとの効果） |

## ドキュメント

- [願い](docs/vision.md) / [要件一覧](docs/requirements/REQ-000.md) / [設計](docs/design/) / [決定](docs/decisions/)
- [再開ポイント](docs/logs/RESUME.md)
- HTML 版: `python docs/build-html.py` → `docs/HTML/index.html`

## 公開（Cloudflare Workers・deploy-kit v1.1）

公開 URL: https://pinball-game.phalanchang.workers.dev

手順の詳細（画面つき）は [DEPLOY.html](DEPLOY.html)。

### 毎回（コードを直してから公開まで・3 コマンド）
```bash
cd /mnt/c/code/20261001_pinball_game   # WSL で
corepack pnpm run dev:cf # ローカル確認（本番と同じ配り方）: http://localhost:8787
corepack pnpm run deploy # 公開。未コミットの変更があれば止まる（commit してから）
```

### 初回だけ
1. `corepack pnpm install`（`wrangler` が入る）
2. `corepack pnpm exec wrangler login`（ブラウザで Authorize。他プロジェクトで済んでいれば不要）
3. 以上。Worker 名は `wrangler.jsonc` の `name`（変えると URL が変わる）

### 仕組み（1 行）
`pnpm run deploy` は「未コミットチェック → `pnpm build`（tsc + vite → `dist/`）→ `wrangler deploy`」の順に走り、`wrangler.jsonc` の `assets.directory`（`./dist`）のファイルを Cloudflare の全拠点に配る。
`pnpm deploy`（run なし）は pnpm の組み込みコマンドで別物なので注意。
設定の型は cf_workers_lab の **deploy-kit v1.1**（配置日は `PLACED.md`）。改良版が出たら lab から差分を再配置してもらう。

## ライセンス

[MIT](LICENSE)
