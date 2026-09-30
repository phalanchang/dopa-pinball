# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# pinball_game（Dopa Pinball 仮称）

デッキ構築（ローグライト）× ドーパミン系の Web ピンボール。ボールがオブジェクトに当たるたびに点・お金・効果が出て、
ラウンドクリア後のショップでオブジェクト購入／強化して盤面を育てる。願いの出典は `docs/human/memo.md`。

## 開発環境

- WSL Ubuntu（Windows 側に docker は無い）
- Node 24 (nvm) + corepack pnpm 9.15
- 起動の枕詞（パスは `20261001_pinball_game`）:
  ```bash
  wsl bash -lc 'source ~/.nvm/nvm.sh && cd /mnt/c/code/20261001_pinball_game && corepack pnpm <script>'
  ```

## コマンド

| script | 内容 |
|---|---|
| `dev` | Vite 開発サーバ（http://localhost:5173、`--host` 付き） |
| `build` | `tsc --noEmit` ＋ `vite build` → `dist/`（静的。Cloudflare Workers にそのまま載る） |
| `lint` / `lint:fix` | Biome（`src` `tests`）。**CRLF が混ざると format エラー** → `lint:fix` で直る |
| `typecheck` / `test` | tsc / Vitest（`tests/unit/**` のみ） |
| `e2e` | Playwright（webServer で Vite を port 5199 に自動起動） |
| `sim` | `SIM=1 vitest run` → `tests/sim/balance.test.ts`。ボット自動プレイでバランス（スコア・所持金・到達ラウンド・ハマり）を計測 |

- 単体テスト 1 本: `corepack pnpm exec vitest run tests/unit/physics.test.ts -t "フリッパー"`
- E2E 1 本: `corepack pnpm exec playwright test -g "ショップ"`
- E2E はページを `/?debug` で開くと `window.__pinball`（`Game` インスタンス）が公開される。`debugForceEnd(true|false)` でクリア／ゲームオーバーを強制できる
- E2E 証跡は `IT/evidence/<TS>/`（`tests/e2e/evidence-fixture.ts` の `evidence.capture()`、teardown が `試験ケース一覧.md` を生成。Git 管理外）
- Windows 側 Python でファイルを書くときは `newline="\n"` を指定（`.gitattributes` で LF 固定）

## アーキテクチャ

依存ゼロの Canvas2D ゲーム（ADR-001）。1 フレーム = 固定ステップ 1/120 秒（`src/main.ts`）× 物理サブステップ 8。

- `src/physics/` — 自前物理。`collide.ts` は円 vs カプセル線分／円の純関数（`resolve` は面の表面速度を受け取り、フリッパーの打ち返しはこれで出る）。`world.ts` の `World` がボール・フリッパー・壁・オブジェクト当たり判定を持ち、`step()` が `PhysEvent[]`（object/sling/flipper/wall/drain）を返す。ゲームルールは知らない
- `src/game/table.ts` — 盤面ジオメトリ（論理 480×820、壁・スリング・デフレクター・フリッパー定義・配置スロット `SLOTS`）。形状を変えたら `pnpm sim` でハマり（ボール停止）が出ないか確認する
- `src/game/` のルール層は純関数中心でテスト対象: `catalog.ts`（オブジェクト 8 種の定義＝DAT-001 の正）、`effects.ts`（`computeHit` = 種類×Lv → 点/お金/倍率/特殊）、`rules.ts`（目標スコア・利子・コンボ倍率などの式）、`state.ts`（`RunState` とショップ操作。オブジェクトは `slot` 番号で盤面に置かれる）。乱数は `Rng` を注入（テストは `makeRng(seed)`）
- `src/game/game.ts` の `Game` が中枢: 物理イベント → `activate()`（効果適用・ボム/稲妻の連鎖・分裂）→ `Fx` 演出・`sound` 再生・ラウンド判定。フェーズは `title | play | result | shop | gameover`。UI へは `GameListener`（`hud` / `roundEnd` / `mascot`）で通知するだけで DOM を触らない。`run.objects` を変えたら `syncColliders()` で物理側に反映する
- `src/render/` — `renderer.ts`（盤面描画。`drawObject` はショップのアイコンでも共用）、`fx.ts`（パーティクル・リング・浮遊テキスト・稲妻・揺れ・フラッシュ・ヒットストップ）
- `src/audio/audio.ts` — Web Audio 合成の SFX（名前 `Sfx` 単位 → 将来 sound_studio 素材へ差し替える単位）と先読みスケジューラの BGM。`unlock()` はユーザー操作内で呼ぶ
- `src/ui/` — `screens.ts`（HUD とタイトル/結果/ショップ/ゲームオーバーの DOM オーバーレイ）、`mascot.ts`（猫の Canvas 描画とセリフ。`public/assets/heroine.png` があれば女の子画像を表示）
- ソースのコメントに設計 ID（FNC-/DAT-/SCR-）を書いている。挙動を変えたら対応する `docs/design/*.md` も更新する

## ドキュメント規約（ID 連鎖型）

このプロジェクトは **ID 連鎖型のドキュメント規約**で進める。全成果物に ID を振り、上流・下流を相互リンクして再現性（中断→再開 / 横展開）を担保する。

- `docs/conventions.md` — **ID 体系・ステータス・リンク規約（最初に読む）**
- `docs/playbook.md` — 開発フロー F0〜F8（願い→要件→設計→計画→製造→試験）とゲート
- `docs/design-method.md` — 要件→設計の導出ロジック（名詞→データ / 動詞→機能 / 動線→画面）
- `docs/vision.md` — 願い（WSH）
- `docs/requirements/REQ-###.md` — 要件（受入基準 Given/When/Then、`satisfies`/`realized_by`）
- `docs/design/`（DAT/FNC/SCR/FLW）・`docs/decisions/`（ADR）・`docs/tasks/`（TSK）・`docs/tests/`（TST）
- `docs/reviews/RVW-###.md` — レビュー記録（関門通過の証跡）/ `RRQ-###.md` — 人間へのレビュー依頼書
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
- 現状（2026-09-30）: MVP は 🟦 暫定合意で製造済み。RRQ-001（試遊レビュー）が open。要望は CR として起票する

## 参考

- 前プロジェクト: `c:/code/20260419_note_library` （`phalanchang/phalanchang-note-library`）— 規約・テスト構成・CI の参照元
- 前身 `c:/code/20260626_pingball` は空（流用なし）
