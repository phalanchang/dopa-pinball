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
| `dev:cf` | ビルドして `wrangler dev` で dist/ を配る（本番と同じ配り方、http://localhost:8787） |
| `e2e:cf` | E2E を `dev:cf` 上で流す（Vite の開発サーバーは無いファイルにも 200 を返すので、404 系の問題はこちらでしか出ない） |
| `deploy` | Cloudflare へ公開。**AI は実行しない（login も）**。必ず `pnpm run deploy`（`pnpm deploy` は別物）。`predeploy` が未コミットチェック → build を走らせる |
| `promo` | ツイート用プロモ動画を収録（`tests/promo/promo.spec.ts`・`playwright.promo.config.ts`）。CDP screencast で 1 コマずつ取り込み、音は `?debug` の `__sound.captureStream()` を MediaRecorder で録って ffmpeg（WSL の `/usr/bin/ffmpeg`）で MP4 化 → `IT/promo/<TS>/`（Git 管理外） |
| `captures` | 画面キャプチャ集を撮り直す（`tests/captures/captures.spec.ts`・`playwright.captures.config.ts`）。スマホ・PC の各状態を `docs/assets/captures/` に JPEG で保存し `index.html` を作る（Git 管理する。設計書の `/docs/assets/captures/` で見られる）。見た目を変えたら撮り直す |
| `sim` | `SIM=1 vitest run` → `tests/sim/`。`balance.test.ts` は 4 キャラの通しプレイ（到達ラウンド・下部滞在率）、`facilities.test.ts` は同じ盤面で施設ごとの効果（下部滞在率・ヒット/分）。盤面形状や施設・物理を変えたら回して比較する |

- 単体テスト 1 本: `corepack pnpm exec vitest run tests/unit/physics.test.ts -t "フリッパー"`
- E2E 1 本: `corepack pnpm exec playwright test -g "ショップ"`
- E2E はページを `/?debug` で開くと `window.__pinball`（`Game` インスタンス）と `window.__slots`（スロット座標）が公開される。`debugForceEnd(true|false)` でクリア／ゲームオーバー、`debugJumpRound(n)` で任意ラウンドへ。E2E の共通処理（タイトル → キャラ選択）は `tests/e2e/helpers.ts`
- E2E 証跡は `IT/evidence/<TS>/`（`tests/e2e/evidence-fixture.ts` の `evidence.capture()`、teardown が `試験ケース一覧.md` を生成。Git 管理外）
- Windows 側 Python でファイルを書くときは `newline="\n"` を指定（`.gitattributes` で LF 固定）
- 公開まわり（`wrangler.jsonc` / `scripts/predeploy-check.mjs` / `DEPLOY.html` / `PLACED.md` / `.dev.vars.example`）は cf_workers_lab の deploy-kit が配置したもの。直したいときは lab 側へ依頼する（このプロジェクトから書き換えない）
- `git add -A` の前に `git status` で、自分が作っていないファイル（人間やキットが置いたもの）が混ざっていないか見る

## アーキテクチャ

依存ゼロの Canvas2D ゲーム（ADR-001）。1 フレーム = 固定ステップ 1/120 秒（`src/main.ts`）× 物理サブステップ 8。

- `src/physics/` — 自前物理。`collide.ts` は円 vs カプセル線分／円の純関数（`resolve` は面の表面速度を受け取り、フリッパーの打ち返しはこれで出る）。`world.ts` の `World` がボール・フリッパー・壁・オブジェクト当たり判定を持ち、`step()` が `PhysEvent[]`（object/sling/flipper/wall/drain）を返す。ゲームルールは知らない
- `src/game/table.ts` — 盤面ジオメトリ（論理 480×820、壁・スリング・デフレクター・フリッパー定義・配置スロット `SLOTS`）。形状を変えたら `pnpm sim` でハマり（ボール停止）が出ないか確認する
- `src/game/` のルール層は純関数中心でテスト対象: `catalog.ts`（オブジェクト 9 種＝DAT-001 の正、Lv 上限 30）、`gems.ts`（宝石 6 種・ランク・ソケット/レアリティの表と `applyGems` ＝DAT-004 の正。CR-015）、`effects.ts`（`computeHit` = 種類×Lv → 点/お金/倍率/特殊）、`rules.ts`（目標スコア・利子・コンボ・強化費・制限時間・安全弁 300 個などの定数と式）、`facilities.ts`（施設 3 種の価格・式・盤面上の位置）、`characters.ts`（キャラ 4 人＝DAT-003）、`records.ts`（ベスト記録の localStorage。失敗しても無視）、`state.ts`（`RunState` とショップ・配置・施設・宝石（`run.gems` 宝石袋、`ObjectInstance.sockets`）の操作）。乱数は `Rng` を注入（テストは `makeRng(seed)`）
- オブジェクトは `slot` 番号で盤面に置かれ、`slot === STORAGE (-1)` は倉庫。当たり判定・連鎖は必ず `placed(run)` を使う（`run.objects` をそのまま回すと倉庫の物まで発動する）
- 価格は `state.ts` の `price()` を通す（シロのパッシブ 20% 引きがここで効く）
- `src/game/game.ts` の `Game` が中枢: 物理イベント → `activate()`（効果適用・ボム/稲妻の連鎖・分裂）→ `Fx` 演出・`sound` 再生・ラウンド判定。フェーズは `title | select | play | result | shop | gameover`。スキル（`useSkill`、キャラ別の分岐）・オートフリッパー（`updateAuto`。手動入力と OR）・制限時間（`updateTimer`）もここ。UI へは `GameListener`（`hud` / `roundEnd` / `mascot`）で通知するだけで DOM を触らない。`run.objects` を変えたら `syncColliders()` で物理側に反映する
- `src/physics/world.ts` は施設の物理も持つ（`world.facilities` は `syncColliders()` で `run.facilities` からコピー）。ボールリフトは `ball.liftTime`（最後のオブジェクトヒットからの秒数）が閾値を超えたら上部へワープ（その場で打ち上げるとスリングの角で戻ることがある）、ファンは一回ごとの吹き返し（`ball.fanCd`）。常時力をかける方式はボールが浮いたまま止まるので不可（FNC-009 の経緯）
- `src/render/` — `renderer.ts`（盤面描画。`drawObject` はショップのアイコンと配置エディタでも共用。ボール 40 個超で発光・残像を省く）、`fx.ts`（パーティクル・リング・浮遊テキスト・稲妻・揺れ・フラッシュ・ヒットストップ）
- `src/audio/audio.ts` — Web Audio 合成の SFX（名前 `Sfx` 単位 → 将来 sound_studio 素材へ差し替える単位）と先読みスケジューラの BGM。`unlock()` はユーザー操作内で呼ぶ
- `src/ui/` — `screens.ts`（HUD・操作バーとタイトル/キャラ選択/結果/ショップ（3 タブ）/ゲームオーバーの DOM オーバーレイ。`tick()` は毎フレーム呼ばれスキルゲージと残り時間を更新）、`editor.ts`（ショップ強化タブの盤面エディタ: タップ＝強化・長押し＝連続強化・ドラッグ＝付け替え。`fit()` でショップが 1 画面に収まる大きさにする＝スクロールを出さないのが要件 REQ-015）、`describe.ts`（`diffDescribe`: 説明文の「今 → 次」で変わる数字だけを強調。ショップの情報行と施設タブで使う）、`mascot.ts`（`drawCat` でキャラの毛色の猫を描く。女の子画像は `public/assets/heroine-<id>.png` → `heroine.png`。有無はブラウザから確かめず、`vite.config.ts` のプラグインがビルド時に作る `virtual:heroines` の一覧で判定する＝本番で 404 を出さない）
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
- **`docs/human/` は AI 不可侵**（人間の一次ソース。読み取りのみ）。公開リポジトリには含めない（`.gitignore` 済み・過去の履歴からも除去済み）
- 各フェーズ末でコミットし `docs/logs/RESUME.md` を最新化（中断耐性）。夜間自走は暫定合意 🟦 で進め、朝レビューで確定
- 現状は `docs/logs/RESUME.md` を見る。要望は CR として起票する

## 参考

- 前プロジェクト: `c:/code/20260419_note_library` （`phalanchang/phalanchang-note-library`）— 規約・テスト構成・CI の参照元
- 前身 `c:/code/20260626_pingball` は空（流用なし）
