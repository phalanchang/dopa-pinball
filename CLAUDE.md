# pinball_game

<!-- このプロジェクトの説明（F1 で記入） -->

## 開発環境

- WSL Ubuntu（Windows 側に docker は無い）
- Node 24 (nvm) + corepack pnpm 9.15
- 起動の枕詞例:
  ```bash
  wsl bash -lc 'source ~/.nvm/nvm.sh && cd /mnt/c/code/pinball_game && corepack pnpm <script>'
  ```

## ドキュメント規約（ID 連鎖型）

このプロジェクトは **ID 連鎖型のドキュメント規約**で進める。全成果物に ID を振り、上流・下流を相互リンクして再現性（中断→再開 / 横展開）を担保する。

- `docs/conventions.md` — **ID 体系・ステータス・リンク規約（最初に読む）**
- `docs/playbook.md` — 開発フロー F0〜F8（願い→要件→設計→計画→製造→試験）とゲート
- `docs/design-method.md` — 要件→設計の導出ロジック（名詞→データ / 動詞→機能 / 動線→画面）
- `docs/vision.md` — 願い（WSH）
- `docs/requirements/REQ-###.md` — 要件（受入基準 Given/When/Then、`satisfies`/`realized_by`）
- `docs/design/`（DAT/FNC/SCR/FLW）・`docs/decisions/`（ADR）・`docs/tasks/`（TSK）・`docs/tests/`（TST）
- `docs/reviews/RVW-###.md` — レビュー記録（関門通過の証跡）
- `docs/checklists/` — 要件/設計レビューのチェックリスト
- `docs/logs/RESUME.md`（現在地・上書き）/ `docs/logs/YYYY-MM-DD.md`（経緯・追記）
- `docs/templates/` — 各成果物の雛形　/　`docs/build-html.py` — md→HTML 生成器
- `docs/setup.md`（インフラ/Secrets）・`docs/runbook.md`（運用・障害対応）— 任意の運用ドキュメント
- `docs/metrics/` — 開発効率の定量計測ログ（dev-metrics スキル管理）

## 作業ルール

- destructive 操作（`git push --force`, `git reset --hard`, `rm -rf /*` 系）は禁止。`.claude/settings.local.json` で deny 済み
- コミット前に `pnpm lint` / `pnpm typecheck` / `pnpm test` を通す（CI と同等）
- E2E は Playwright + evidence-fixture で `IT/evidence/<TS>/` にスクショを残す（前プロジェクト `c:/code/20260419_note_library` 参照）
- **トレーサビリティ**: 要件に紐づかない設計・実装は作らない。成果物は上流（何を満たすか）と下流（何で実現するか）を持つ
- **レビュー関門**: `draft→reviewed` はチェックリスト全項目に照らし RVW 記録を残す（記録なきレビューは未実施）。Must は人間レビュー必須。**人間レビューの依頼は RRQ（依頼書）1枚＋HTML パスで行い、open の間は先へ進まない**。HTML 化は `python docs/build-html.py`
- **改修は CR で起票**: 開発中の「こうしたい/直したい」は `change-request` スキルで `docs/changes/CR-###.md` に起票してから進める。単純なタスク追加は `task-intake` スキルで WBS へ
- **会話で詰めた内容は docs に反映してから進む**: チャットで固めた手順・比較・決定は、対応する成果物（REQ/ADR/TSK 等）に書いてビルドしてから実行する
- **`docs/human/` は AI 不可侵**（人間の一次ソース。読み取りのみ）
- 各フェーズ末でコミットし `docs/logs/RESUME.md` を最新化（中断耐性）。夜間自走は暫定合意 🟦 で進め、朝レビューで確定

## 参考

- 前プロジェクト: `c:/code/20260419_note_library` （`phalanchang/phalanchang-note-library`）— 規約・テスト構成・CI の参照元
