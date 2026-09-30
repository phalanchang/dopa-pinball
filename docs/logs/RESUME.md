# 再開ポイント（現在地・常に最新）

- **最終更新**: 2026-09-30
- **規約バージョン**: conventions v0.7（フル）

## いまどこ
- F0 セットアップ → **済**
- F1〜F8（願い→要件→設計→製造→試験）→ **MVP 製造・自動試験まで済（🟦 暫定合意）**
  - memo.md の方針「一旦作成まで。レビューは完成品を触って追加要望を出す」に従い、RRQ で止めずに製造まで実施
- RRQ-001（試遊レビュー）→ **done**（review1.md → RVW-001。「めちゃくちゃ面白い」、要望 5 件）
- ★今ここ: **CR-001〜005 の F2 要件 — RRQ-002（要件レビュー）open・ユーザーの OK 待ち**（OK 前に設計・製造へ進まない）

## 遊び方
```bash
wsl bash -lc 'source ~/.nvm/nvm.sh && cd /mnt/c/code/20261001_pinball_game && corepack pnpm dev'
```

## 状態
- 要件 REQ-001〜007: `built` 🟦（`verified` は RRQ-001 後）
- 試験 TST-001: 単体 19 / E2E 4 すべて pass
- 未検証（手動）: 効果音・BGM（REQ-006）、女の子画像の差し込み（REQ-007）

## 参考（環境の既知事実のみ）
- 前身 PJ `C:/code/20260626_pingball` は空（流用なし）
- 隣接 PJ: sound_studio（SFX/BGM 素材の供給元候補。`src/audio/audio.ts` の SFX 名単位で差し替え可能）
- 公開するなら Cloudflare Workers + deploy-kit（`pnpm build` の `dist/` をそのまま載せられる。deploy は人間が依頼）

## 改修案件（review1.md 由来）
| CR | 狙い | size | 要件 | 親TSK |
|---|---|---|---|---|
| CR-001 | ボール上限撤廃 | S | REQ-008 | TSK-002 |
| CR-002 | オブジェクト付け替え D&D | M | REQ-009 | TSK-008 |
| CR-003 | レベル上限拡張＋強化費急増 | S | REQ-010 | TSK-015 |
| CR-004 | 施設で下部の滞留を解消 | M | REQ-011 | TSK-021 |
| CR-005 | オートフリッパー（マネー解放） | M | REQ-012 | TSK-028 |

## 次の一手
1. RRQ-002 の回答を受けて RVW-002 を記録、QST-001〜008 を反映
2. S 案件（CR-001/003）は製造へ、M 案件（CR-002/004/005）は設計（F4）→ RRQ へ
