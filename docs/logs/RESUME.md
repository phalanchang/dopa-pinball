# 再開ポイント（現在地・常に最新）

- **最終更新**: 2026-12-11
- **規約バージョン**: conventions v0.7（フル）

## いまどこ
- MVP（REQ-001〜007）→ 製造・試験済み。RRQ-001（試遊）→ RVW-001、🟦 は RVW-002 で合意に確定
- review1 の要望 5 件（CR-001〜005）＋チャットでの追加 2 件（CR-006 キャラ・スキル / CR-007 制限時間）
  → ユーザーが「実装まで進めてよい」と一任（RVW-002）→ **7 件とも製造・自動試験まで済（TST-002 pass）**
- 2026-10-01: 「強化のたびにスクロールが面倒」→ CR-008（盤面タップ強化・スクロールなしのショップ）を案 A で実装済み（TST-003 pass）
- 2026-10-01: review2（CR-008 前の版の感想）→ RVW-003。CR-009（大量時の倍率・スロー）/ CR-010（倍率・得点で音が派手に）を実装（TST-004 pass）
- 2026-12-11: 設計書を Cloudflare Pages の /docs/ で公開（CR-011、PR #1）。RRQ-004 で CR-001〜010 の ID 連鎖を点検 → RVW-004 で承認・補修（双方向リンク 10 か所、CR-009/010 の TSK-049〜056 起票、RRQ-003 を 10 件に改題）
- 2026-12-11: 「買い物フェーズが見づらい」→ CR-012（Issue #2）。画面キャプチャ集（`pnpm captures` → /docs/assets/captures/）を作成。見た目の案は SCR-002 に追記、RRQ-005 で確認する
- 2026-12-11: 「細かい統計をリーダーボードに」→ CR-018（Issue #14、PR #15）。RRQ-011 → RVW-011 で「この端末だけ」で承認、製造済み（`src/game/stats.ts`、ランキングはタイトルとゲームオーバーから）
- 2026-12-11: CR-012 の試作（`claude/shop-visual`）と RRQ-005（before/after）を作成。RRQ-005 → RVW-005 で承認、PR #12 でマージ（残りは iPhone での確認）
- 2026-12-11: 「スキルを自動使用する買い物が欲しい」→ CR-013（オートスキル）。REQ-019 / FNC-012 → RRQ-006 を「全部推奨で」承認（RVW-006）→ 実装・単体テスト済み（PR #4）
- ★今ここ: **RRQ-003（追加機能 10 件の試遊レビュー）open — ユーザーの試遊待ち**。OK で CR-001〜010 を done に（https://dopa-pinball.pages.dev/ で遊べる）

## 遊び方
```bash
wsl bash -lc 'source ~/.nvm/nvm.sh && cd /mnt/c/code/20261001_pinball_game && corepack pnpm dev'
```

## 状態
- 要件: REQ-001〜007 built（合意済み）/ REQ-008〜017 built（F8 検証中）
- 試験: TST-001（MVP）・TST-002（追加 7 件）・TST-003（CR-008）・TST-004（CR-009/010）: 単体 41 / E2E 11 すべて pass
- sim: `pnpm sim`（通しプレイの到達ラウンド ＋ 施設ごとの下部滞在率・ヒット数）
- 未検証（手動）: 効果音・BGM、スマホでのドラッグ操作、キャラ間のバランス、女の子画像の差し込み

## 公開（Cloudflare Workers・deploy-kit v1.1、2026-10-01 配置）
- URL: https://pinball-game.phalanchang.workers.dev（手順は `DEPLOY.html`）
- AI 側で確認済み: キットの内容 / `pnpm run deploy` で predeploy（未コミットチェック → build）が走ること / wrangler 導入 / `dev:cf` 上で E2E 11 件 pass
- **初回公開 済（2026-10-01、人間が実行）**: コミット aa2bc06（2026-11-28 の履歴作り直し前は 4da8b91）/ Version ID `b83a4e84-aa06-4f80-b470-dcfba1c4075d`。公開 URL の index・JS・CSS が 200、JS はローカルビルドと同サイズ（AI が curl で確認）
- 次回からの公開: WSL で `source ~/.nvm/nvm.sh` → commit → `corepack pnpm run deploy`（nvm を読み込まないと Windows 側の corepack が呼ばれて失敗する）
- 残り（人間）: 公開 URL で PC・スマホとも 1 戦（DEPLOY.html 手順 6）

## GitHub（2026-11-28 公開）
- 公開リポジトリ: https://github.com/phalanchang/dopa-pinball（MIT）
- `docs/human/`（人間のメモ）は Git 管理外にし、過去の全コミットからも取り除いてから公開（ファイルはローカルにのみ残る）
- 履歴の作り直しでコミット番号が全部変わった。作り直し前の履歴はローカルの `backup/before-public` ブランチに残している（**push しない**）

## 改修案件
| CR | 狙い | size | 要件 | 状態 |
|---|---|---|---|---|
| CR-001 | ボール上限撤廃 | S | REQ-008 | verify（RRQ-003） |
| CR-002 | オブジェクト付け替え D&D | M | REQ-009 | verify |
| CR-003 | レベル上限 Lv30＋強化費急増 | S | REQ-010 | verify |
| CR-004 | 施設で下部の滞留を解消 | M | REQ-011 | verify |
| CR-005 | オートフリッパー | M | REQ-012 | verify |
| CR-006 | キャラクター 4 人＋スキル | M | REQ-013 | verify |
| CR-007 | ラウンド 10 以降の制限時間 60 秒＋ベスト記録 | S | REQ-014 | verify |
| CR-008 | スクロールなしで強化（盤面タップ強化） | M | REQ-015 | verify |
| CR-009 | ボール大量時も倍率が乗る・見分けられる・スロー解消 | S | REQ-016 | verify |
| CR-010 | 倍率・獲得ポイントで音が派手に | S | REQ-017 | verify |
| CR-011 | 設計書を Cloudflare Pages の /docs/ で公開 | S | （運用） | verify（PR プレビュー確認待ち） |
| CR-012 | 買い物フェーズを見やすくする＋画面キャプチャ集 | M | REQ-018 | verify（RVW-005 で承認・実装済み。iPhone で確認） |
| CR-015 | オブジェクトに宝石ソケット・宝石で追加効果 | M | REQ-021 | verify（RVW-008 承認 → 実装・TST-008 pass。Issue #7） |
| CR-013 | オートスキル（スキルの自動発動）をショップで買える | M | REQ-019 | verify（実装済み。試遊待ち） |
| CR-016 | スキルスロット（固定スキル＋追加スキル枠） | M | REQ-022 | verify（RVW-009 承認・実装済み・PR #11） |
| CR-017 | バージョン選択（クラシックを /classic/ に残し、ベスト記録を版別に） | M | REQ-023 | verify（RVW-010 承認・実装済み。本番公開はユーザー判断） |

## 参考（環境の既知事実のみ）
- 前身 PJ `C:/code/20260626_pingball` は空（流用なし）
- 隣接 PJ: sound_studio（SFX/BGM 素材の供給元候補。`src/audio/audio.ts` の SFX 名単位で差し替え可能）
- 女の子画像: `public/assets/heroine-<mike|kuro|shiro|tora>.png` → なければ `heroine.png`
- 公開するなら Cloudflare Workers + deploy-kit（`pnpm build` の `dist/` をそのまま載せられる。deploy は人間が依頼）

## 次の一手
1. RRQ-003 の回答を RVW-003 に記録 → OK なら CR-001〜010 を done、REQ-008〜017 を verified
2. 要望は `change-request` で新しい CR に
