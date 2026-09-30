---
lab_path: c:/code/20260614_phalanchang_project_leading
version: 0.7
---

# ドキュメント規約（ID 体系とトレーサビリティ）

**規約バージョン: 0.7**　|　最終更新: 2026-07-08

> 先頭の frontmatter（lab_path / version）は pull・版差通知のための機械可読ヘッダ（FNC-003）。
> 配布時に自動設定される。version は下の版数表記と常に一致させる。

> フロー全体は [playbook.md](./playbook.md)、要件→設計の導出は [design-method.md](./design-method.md) を参照。

このプロジェクト群で共通に使う、ドキュメントの ID とリンクの規約。
再現性（中断→再開 / 別プロジェクトへの横展開）の背骨はこの ID 連鎖にある。

> 各プロジェクトは、この規約のどのバージョンで構築したかを記録すること
> （例: プロジェクトの `docs/conventions.md` 冒頭の版数）。後で差分を取り、改善を持ち帰る基準になる。

## ID 体系

プレフィックスは **3文字に統一**、番号は **3桁ゼロ埋め**（`PREFIX-###`）。各シリーズの一覧ファイルは `-000` を予約する。

| プレフィックス | 対象 | 例 |
|---|---|---|
| `WSH-` | 願い (Wish)         | `WSH-001` |
| `ACT-` | 登場人物 (Actor)    | `ACT-001` |
| `REQ-` | 要件 (Requirement)  | `REQ-001`（一覧 `REQ-000`） |
| `SCR-` | 画面 (Screen)       | `SCR-003` |
| `FNC-` | 機能 (Function)     | `FNC-007` |
| `DAT-` | データ (Data)       | `DAT-002` |
| `FLW-` | フロー (Flow)       | `FLW-001` |
| `TSK-` | タスク (Task)       | `TSK-001`（一覧 `TSK-000`） |
| `TST-` | 試験 (Test Case)    | `TST-001` |
| `RVW-` | レビュー記録 (Review) | `RVW-001`（一覧 `RVW-000`） |
| `RRQ-` | レビュー依頼書 (Review Request) | `RRQ-001`（事前ゲート。RVW は事後記録） |
| `CR-`  | 改修案件 (Change Request) | `CR-001`（`docs/changes/`。一覧はビルドで自動） |
| `TIP-` | 技術メモ (Knowledge) | `TIP-001`（`docs/knowledge/`） |
| `ADR-` | 決定の記録          | `ADR-001` |
| `QST-` | 未決事項 (Question) | `QST-001` |
| `ISS-` | 課題 (Issue)        | `ISS-001` |

> 例外的な採番: 日次ノート（`docs/notes/`）は連番でなく **`NOTE-YYYY-MM-DD`**（日付キー）。

## 2つの鉄則

1. **一度振った ID は意味を変えない。** 不要になっても欠番のまま残し、再利用しない。
   過去の自分との対話（なぜこうしたか）を成立させるため。
2. **リンクは上流・下流を両方持つ。** 各成果物は「何を満たすか（上流）」と
   「何で実現されるか（下流）」を記す。これがそのままトレーサビリティ・マトリクスになる。

連鎖の背骨：　`WSH → REQ → (ACT) → SCR / FNC / DAT / FLW → TSK → ログ / TST`

## リンクの持ち方（frontmatter ＋ 本文）

機械可読なリンクは YAML frontmatter に持たせる。後で「トレース表」「未実装要件一覧」
「進捗」を自動生成できる（手で表を保守しない）。本文中では `REQ-005` のように ID を直書きで参照する。

```yaml
---
id: REQ-005
satisfies: [WSH-002]                      # 上流: どの願いを満たすか
actors:   [ACT-001]
priority:  Must                          # MoSCoW: Must / Should / Could / Won't
status:    draft                         # ステータス（下記）
realized_by: [SCR-003, FNC-007, DAT-002] # 下流: 設計フェーズで追記
---
```

### リンク用語（成果物タイプ別）

上流・下流リンクの **frontmatter フィールド名を成果物タイプごとに統一**する（手書きの揺れ・片方向リンク切れを防ぐ）。

| 成果物 | 上流（何を満たすか） | 下流 / 依存 |
|---|---|---|
| REQ | `satisfies: [WSH-###]` | `realized_by: [SCR/FNC/DAT/FLW-###]` |
| SCR / FNC / DAT / FLW | `realizes: [REQ-###]` | （REQ の `realized_by` と相互一致させる） |
| TSK | `satisfies: [REQ-###]` | `implements: [設計-###]` / `depends_on: [TSK-###]` |
| TST | `verifies: [REQ-### / 設計-###]` | — |
| ADR | `relates_to: [REQ/設計-###]` | — |
| RVW | `target: [対象-###]` | `checklist: <name>@<版>` |
| RRQ | `target: [対象-###]` | `related_task: [TSK-###]`（レビュー作業タスク） |
| CR  | 本文の成果物リンク欄で REQ/RRQ/RVW/TSK を列挙 | `size: S/M/L` が工程を決める |
| TIP | `origin: <projects.tsv の key>` | `applies_to: [key, …]`（適用先が3つで昇格候補） |

> `realizes` ↔ `realized_by` は**双方向で一致**させる。手書き運用では片方向の付け忘れが入りやすいので、
> 設計レビュー（design-review）の A-2 で必ず突き合わせ、いずれ frontmatter からの自動生成に移すのが望ましい。

## ステータスのライフサイクル

状態を持つ成果物の `status`:

- **要件 / 設計（REQ・SCR・FNC・DAT・FLW）**: `draft`（起草） → `reviewed`（レビュー済） → `agreed`（合意） → `built`（製造済） → `verified`（試験合格）
- **タスク（TSK）**: `todo` → `doing` → `done`（対応する TST 合格で要件が `verified`）。やらないと決めたタスクは `dropped`（Won't 扱い・0pt・完了率に計上しない）
- **決定（ADR）**: `proposed` → `accepted` / `rejected` / `superseded`(by ADR-###)
- **試験（TST）**: `pass` / `fail` / `manual`
- **改修案件（CR）**: `wish` → `req` → `design` → `build` → `verify` → `done`（size=S は要件→製造→検証、M は＋設計、L は＋願い）。
  途中で「やらない」と確定した案件は `dropped`（取り下げ。理由と判断の経緯を本文と RVW に残す。削除はしない）
- **レビュー依頼（RRQ）**: `open` → `done`
- **技術メモ（TIP）**: `captured`（記録） → `promoted`（昇格。**3の法則**: 3プロジェクトで使ったら共通資産化を検討）

### 暫定合意 🟦（非同期協働）

夜間などユーザー不在時に AI が自走する場合、本来 `agreed` に人間合意が要る成果物を
**暫定合意 🟦（provisional）** として先へ進めてよい。ただし:
- 手戻りは許容コストと割り切る（巻き戻し可能な粒度で進める）
- 起床後レビュー（朝レビュー）で人間が確定 or 差し戻す。**🟦 のまま `verified` にはできない**
- どこまで自走したかを RESUME.md と RRQ（レビュー依頼）に必ず残す

### レビュー関門（draft → reviewed → agreed）

起草した本人（特に AI）がそのまま合意に進むと、視点が偏って穴が残る。そこで
**「起草」と「レビュー」を状態で分離する**。

- `draft` → `reviewed`: 起草物を**チェックリストに照らして**レビューし、指摘を反映した状態。
  - レビュー観点はチェックリスト（`docs/checklists/*-review.md`、各項目に安定 ID を振る）を使う。
  - **レビュー実施時は必ずレビュー記録（`RVW-###`）を作成する。** テンプレ `docs/templates/review-record.md` に従い、
    使用したチェックリストの**全項目に結果を付ける**（該当なしも理由を明記）。記録は `docs/reviews/RVW-###.md`
    （フロー文書・追記不変、一覧は `RVW-000`）。
  - **記録なきレビューは「未実施」とみなす。** 「レビューした」という主張だけでは `reviewed` に進めない。
    RVW 記録が関門通過の唯一の証跡。
  - **人間レビュー時は HTML で提示する。** 人間にレビューを依頼するときは、対象成果物（vision / requirements など）を
    Markdown から HTML に変換して読みやすい形で出す。`python docs/build-html.py` で `docs/HTML/` に再生成できる
    （md が唯一のソース、人が読む最新版は HTML）。生の md を貼って「確認して」で済ませない。
  - **人間レビューの依頼は RRQ（レビュー依頼書）で行う。** 対象一覧・確認観点・進め方を `docs/reviews/RRQ-###.md`
    に1枚でまとめ、HTML パスを1つ渡すだけでレビューが始められる形にする。**RRQ が `open` の間は当該フェーズを
    先へ進めない**（事前ゲート）。結果は従来どおり RVW（事後記録）に残す。RRQ=依頼、RVW=証跡、の2段構え。
  - 指摘と対応は RVW 記録に残す。後回しの課題は ISS、重大な判断は ADR、曖昧な未決は QST に切り出す。
- `reviewed` → `agreed`: 内容に合意し、設計・製造に進めてよいと確定した状態。

### レビューの独立性（優先度で濃淡をつける）

レビューは起草と別視点で行うのが理想。優先度（MoSCoW）に応じて最低ラインを変える。
RVW の frontmatter に `review_pattern: A | B | C` を記録して後から監査できるようにする。

| 優先度 | 最低ライン | パターン |
|---|---|---|
| **Must**  | **人間レビュー必須** | A: 人間が起草物をレビュー（AI 起草＋人間承認でも可） |
| **Should** | 独立レビュー以上 | B: 別セッション/別モデル/別プロンプトの AI が独立レビュー |
| **Could / Won't** | 機械適用＋確認で可 | C: 同一 AI ＋チェックリスト機械適用＋ユーザー確認 |

### 受入基準チェックボックスの意味

要件の受入基準（`- [ ] Given … When … Then …`）の `[x]` は、
**試験フェーズで実際に確認できた（`verified`）時点で付ける**。
`reviewed` 段階ではすべて `[ ]` のままが正しい（レビュー済 ≠ 試験合格）。

## 改修フロー（CR = Change Request）

開発中に出た「こうしたい / 直したい / 足したい」は、いきなり実装せず **1件の改修案件（`docs/changes/CR-###.md`）として起票**する
（`change-request` スキルが起票〜WBS タスクツリー生成まで担う）。
- `size` で工程を出し分け: **S**=要件→製造→検証 / **M**=＋設計 / **L**=＋願い。
- 各フェーズは「起草 → RRQ（事前依頼）→ **人間 OK まで停止** → RVW（事後記録）→ 次へ」で進める。
- 単なる作業タスクの追加（設計判断を伴わない）は CR ではなく `task-intake` スキルで WBS へ直接登録する。

## docs/human/ — 人間の一次ソース層（AI 不可侵）

ユーザーの生プロンプト・手書きメモ・素材は `docs/human/` に**原文のまま**保存する。
- **AI はこの配下を作成・編集・要約上書きしない**（読み取りのみ）。人間の意図の原典であり、WSH / REQ / ISS のトレース根になる。
- AI が要約・構造化したものは通常の成果物（vision / requirements 等）側に書き、human/ の原文へリンクする。

## docs/notes/ — 日次ジャーナル層

学習・運用の生ノートは `docs/notes/NOTE-YYYY-MM-DD.md` に追記蓄積する（索引はビルドで自動生成）。
- **notes = 日々の生メモ（フロー）**、**knowledge/TIP = 昇格済みの再利用ノウハウ（ストック）** と棲み分ける。
- ノートから繰り返し使う知見が出たら TIP に切り出す。

## プロファイル（軽量 / フル）

プロジェクトの規模・期間に応じて規約の展開量を選ぶ。**テンプレ全展開＝規約運用ではない**（未使用テンプレは死荷重になる）。

| プロファイル | 想定 | docs 構成 |
|---|---|---|
| **フル（既定）** | すべての新規 PJ（2026-07-16 ユーザー確定: 全案件フル版） | 本規約の標準構成（requirements/ design/ changes/ … 全ディレクトリ） |
| **軽量** | ユーザーが明示的に求めた場合のみ | `REQUIREMENTS.md` / `WBS.md` / `WORKLOG.md` 等の**単一ファイル集約**。conventions.md と RESUME.md だけは置く |

- `start-project` は**既定でフルを展開**（プロファイルの質問はしない。軽量は明示要望時のみ）。
- 軽量で始めた PJ が育ったら分割してフルへ移行できる（MindOps で実証済みの移行パス）。

## ストック / フローの区別

- **ストック**（上書き・現在の正）: 願い / 要件 / 設計 / plan / task 仕様 / tasklist / `logs/RESUME.md` / 技術メモ（TIP）
  履歴は git が持つ。手でスナップショットを作らない。
- **フロー**（追記・不変）: ADR / 作業ログ（`logs/YYYY-MM-DD.md`） / 日次ノート（notes/） / レビュー記録（RVW）・依頼（RRQ） / 未決事項（QST） / 課題（ISS） / チェックリスト
  書き換えず追記する（チェックリストは育てる前提で、更新時に版・日付を添える）。
- **一次ソース**（AI 不可侵）: `docs/human/`。原文のまま保存し、AI は読み取りのみ。

## ファイルの所有権（ラボ所有 / PJ 所有）— 還流・配信の契約

配信（push/pull）が現場の資産を壊さず、現場の工夫が正本を汚さないための区分（CR-001 / REQ-002）。

| 区分 | 対象 | 扱い |
|---|---|---|
| **ラボ所有** | `conventions.md` / `playbook.md` / `design-method.md` / `todo-guide.md` / `build-html.py` / `templates/**` / `vendor/**` / `tools/**` / `assets/README.md` | 正本はラボ。**各 PJ が pull で更新する（ラボから push はしない）**。PJ で直接書き換えない |
| **PJ 所有** | `conventions-local.md` / `checklists/**`（配布後）/ 成果物実体（requirements・design・changes・tasks・tests・reviews 等）/ `human/` / `notes/` / `assets/`（README 以外）/ `logs/` / **PJ ルートの `README.md`・`CLAUDE.md`・`.claude/**` ほかルート直下すべて**（セットアップはテンプレ配置のみ・以後の内容は PJ が書く） | PJ の資産。**pull・セットアップとも中身に触れない** |

- **逸脱の置き場**: プロジェクト固有のルール・思いつきの運用変更は `conventions-local.md` に書く。
  そこに書くだけで巡回が還流候補として拾う（追加の報告作業なし）。
- **現場改造は歓迎**: 方針が固まる前の実験としてラボ所有ファイルを直接改造することも起こり得る。
  これは咎める対象ではなく**還流候補そのもの**として巡回が「現場からの提案」と扱う。
  ただし pull で上書きすると改造が消えるため、**還流判断が済むまでその PJ の pull は見合わせる**（データ保護）。

### 中断耐性（RESUME ＋ 日次ログ）

中断→再開のコストを下げるため、ログを2層に分ける。

- **`docs/logs/RESUME.md`（ストック・常時上書き）**: 現在地・直近コミット・次の一手・利用中の規約版を**常に最新化**。
  PC が落ちても、ここを読めば続きから再開できる。
- **`docs/logs/YYYY-MM-DD.md`（フロー・追記）**: セッションごとの目的・決定・成果・次にやることを追記。
  「いつ何をなぜやったか」の経緯はここに残る（数値計測は dev-metrics＋git log に任せる）。
