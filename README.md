# Dopa Pinball（仮称）

ボールがオブジェクトに当たるたびにポイント・お金・効果が弾け、稼いだお金で盤面を育てていく
**デッキ構築（ローグライト）× ドーパミン系** の Web ピンボール。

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

## ライセンス

未定（個人プロジェクト）
