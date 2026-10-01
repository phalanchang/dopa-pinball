# 配置記録（deploy-kit）

このプロジェクトが受け取った「Cloudflare デプロイセット」の記録。
**配置は cf_workers_lab の型に従って行われる**（向きは lab → 対象の一方向。cf_workers_lab ADR-002）。
このプロジェクトから lab のファイルを取りに行かないこと。

| 項目 | 内容 |
|---|---|
| 版 | **deploy-kit v1.1** |
| 配置日 | 2026-10-01 |
| 配置元 | cf_workers_lab（`C:\code\20260821_cf_workers_lab\deploy-kit\` / https://github.com/phalanchang/cf_workers_lab） |
| 配置手順 | 配置元の `deploy-kit/PLACE.md` |
| Worker 名 | `pinball-game` → https://pinball-game.phalanchang.workers.dev |

## 置かれた / 追記されたファイル

| パス | 新規 or 追記 | 中身 |
|---|---|---|
| `wrangler.jsonc` | 新規 | Worker 名 `pinball-game`・`assets.directory = ./dist`（API 無し・Vite ビルドあり） |
| `scripts/predeploy-check.mjs` | 新規 | deploy 前ガード。未コミットの変更があれば止める（Biome の書式に整形済み） |
| `package.json` | 追記 | `dev:cf` / `predeploy` / `deploy` と devDependency `wrangler`。既存の `dev`（vite）・`build`（tsc + vite）は残した（kit の `dev` は `dev:cf` として追加）。`predeploy` の build は `pnpm build` |
| `README.md` | 追記 | 「公開（Cloudflare Workers・deploy-kit v1.1）」節（pnpm 向け。`pnpm deploy` は pnpm の組み込みコマンドなので必ず `pnpm run deploy`） |
| `DEPLOY.html` | 新規 | 公開手順書（初回・毎回・困ったとき） |
| `.dev.vars.example` | 新規 | ローカル環境変数の例（この PJ は未使用。実値は書かない） |
| `.gitattributes` | **見送り（既存）** | 元から `* text=auto eol=lf` があり kit の目的（改行の正規化）を満たすため触らない |
| `.gitignore` | 追記 | `.wrangler/` と `.dev.vars` |
| `PLACED.md` | 新規 | このファイル |

画面（`src/`・`public/`・`index.html`）はこのプロジェクト自身の成果物で、セットには含まれない。

## 再配置の履歴
| 日付 | 版 | 変えたもの |
|---|---|---|
| 2026-10-01 | v1.1 | 初回配置 |
