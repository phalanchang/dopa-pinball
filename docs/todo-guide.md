# ToDo / WBS の使い方

このプロジェクトの ToDo は **Markdown を唯一のソース**にし、`python docs/build-html.py` で
HTML（`docs/HTML/`）に変換して読む。1タスク＝1ファイル（`docs/tasks/TSK-###.md`）。

## 基本の流れ
1. タスクを追加・更新（`docs/tasks/TSK-###.md` の frontmatter を編集）
2. 再生成: `python docs/build-html.py`
3. 一覧 `docs/HTML/tasklist.html`（WBS＋ガント）で確認

## frontmatter の項目
| 項目 | 説明 |
|---|---|
| `id` | タスクID（`TSK-###`）。ファイル名と一致させる |
| `title` | タスク名 |
| `priority` | MoSCoW: `Must` / `Should` / `Could` / `Won't`（ポイント重み 3/2/1/0） |
| `size` | 見積りサイズ: `S` / `M` / `L`（ポイント重み 1/2/3） |
| `tags` | 自由タグ（一覧でフィルタ対象）。例: `[docs, todo-system]` |
| `status` | `todo` → `doing` → `done` |
| `parent` | 親タスクID（空でトップレベル）。WBS の階層になる |
| `start` / `due` | 予定の開始日・終了日（`YYYY-MM-DD`）。ガントの帯 |
| `started_at` | 実着手日時（`YYYY-MM-DD` または `YYYY-MM-DD HH:MM`）。経過バーの起点 |
| `done_at` | 完了日時。ポイント獲得日・台帳に計上 |
| `depends_on` | 先行タスク（例: `[TSK-004]`） |
| `satisfies` / `implements` | 関連する要件・設計のID（任意） |

## ポイント
- **ポイント = 優先度 × サイズ**（例: Must×L = 3×3 = 9）。
- `status: done` ＋ `done_at` を入れた時点で、その日の**獲得ポイント**として台帳に計上される。
- **親タスク（子を持つ）は自前ポイントを持たず**、子リーフの合計を `Σ` でロールアップ表示（二重計上しない）。

## よくある操作
- **着手**: `status: doing` にし、`started_at` に日時を入れる。
- **完了**: `status: done` にし、`done_at` に日時を入れる。
- **新規追加**: `docs/templates/task.md` を雛形に `TSK-###`（連番）で作成。
- **階層化**: 子タスクの `parent` に親IDを入れる。

## 一覧ページ（tasklist.html）の見方
- **WBS**: `parent` で親子インデント。親行は背景色＋太字、子はタイトル左にライン。
- **ガント**: 1日＝1マス。**土曜=水色 / 日曜・祝日=オレンジ**、今日ラインは赤。着手中は経過バー（着手→今日）。
- **フィルタ**: 状態（すべて/着手中/未着手/完了）＋タグ（複数OR）。
- **コンパクト表示**: 「▤ コンパクト」で1行表示に圧縮（設定は記憶される）。
- **進捗バー**: pt加重・タスク数の全体進捗。親行には子の完了率バー。
- **🏆 ポイント獲得台帳**: 完了日順に「いつ・何pt・累計」。
- **📈 週次ポイント**: 完了日の週ごとの獲得ポイント。

## タスクページ（tasks/TSK-###.html）
- ポイント・期間・着手/完了日時・**所要時間**・タグ・依存・**関連リンク**（親 / 依存 / レビュー依頼 RRQ）。
- 着手中は「着手から N 日経過」バー（予定超過も表示）。

## レビューを依頼するとき
人間にレビューを依頼する場合は、**レビュー依頼書（RRQ）** を作る（`docs/templates/review-request.md` →
`docs/reviews/RRQ-###.md`）。依頼書に「対象一覧＋リンク・確認観点・進め方」を書き、**HTML パスを1つ渡す**だけで
レビュアーが動ける。レビュー実施後は **レビュー記録（RVW）** を残す。詳細は [ID・規約](conventions.html)。

## 再生成
```
python docs/build-html.py
```
`docs/*.md`（タスク・要件・設計・レビュー・試験 など）から `docs/HTML/` を再生成する。
