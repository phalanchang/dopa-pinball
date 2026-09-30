# Dopa Pinball（仮称）

ボールがオブジェクトに当たるたびにポイント・お金・効果が弾け、稼いだお金で盤面を育てていく
**デッキ構築（ローグライト）× ドーパミン系** の Web ピンボール。

## ステータス

MVP（🟦 暫定合意）— 試遊レビュー待ち（[RRQ-001](docs/reviews/RRQ-001.md)）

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

女の子画像は `public/assets/heroine.png` に置くと左パネルに表示される。

## スクリプト

| コマンド | 内容 |
|---|---|
| `pnpm dev` | 開発サーバ |
| `pnpm build` | 型検査＋本番ビルド（`dist/`） |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | Biome / tsc / Vitest（コミット前に全部通す） |
| `pnpm e2e` | Playwright。証跡は `IT/evidence/<TS>/` |
| `pnpm sim` | バランス調整用の自動プレイシミュレーション |

## ドキュメント

- [願い](docs/vision.md) / [要件一覧](docs/requirements/REQ-000.md) / [設計](docs/design/) / [決定](docs/decisions/)
- [再開ポイント](docs/logs/RESUME.md)
- HTML 版: `python docs/build-html.py` → `docs/HTML/index.html`

## ライセンス

未定（個人プロジェクト）
