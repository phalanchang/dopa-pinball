# 再現可能な開発フロー（プレイブック）

**版: 0.1**　|　最終更新: 2026-01-01

> 目的: プロジェクトが変わっても同じ手順・同じ関門で進められるよう、フロー全体を一般化して固定する。
> **中身（願い・要件・設計の具体）はプロジェクト固有。手順・ゲート・成果物の“型”は再現可能。** その境界を明示する。
> 関連: [conventions.md](./conventions.md)（ID/ステータス規約）/ [design-method.md](./design-method.md)（設計の導出ロジック）。
> これがこのラボの「フローの正」。固まったら `start-project` スキルへ取り込む。

## 全体像（フェーズとゲート）

```
F0 基盤     F1 願い    F2 要件           F3 アーキ決定   F4 設計                F5 計画   F6 タスク  F7 製造  F8 検証
conventions WSH       REQ(+レビュー関門) ADR / QST       DAT/FNC/FLW/SCR        plan.md   TSK       実装     TST
templates   vision    draft→reviewed→    accepted/       名詞→DAT,動詞→FNC,     歩く骨格           歩く骨格 受入基準
git init              agreed             resolved        受入基準→制約,動線→SCR  DoD       depends   先行     →TST＋目視
```

各フェーズ末で **コミット**し、**RESUME.md を最新化**する（中断耐性）。状態を持つ成果物は `draft → reviewed → agreed → built → verified`。

## 横断ルール（全フェーズで常時適用）
1. **トレーサビリティ**: すべての成果物は上流（何を満たすか）と下流（何で実現するか）を持つ。要件に紐づかない設計は作らない。
2. **レビュー関門 ＋ RVW 記録**: `draft→reviewed` はチェックリスト全項目に照らし、RVW 記録（証跡）を必ず残す。記録なきレビューは「未実施」。優先度で独立性に濃淡（Must=人間 / Should=別AI / Could=同一AI）。**人間にレビューを依頼するときは、対象成果物を Markdown から HTML に変換して提示する**（`python docs/build-html.py` で再生成。md が唯一のソース、人が読む版は HTML）。生の md を貼るだけで「レビューしてください」としない。
3. **決定は ADR、未決は QST**: 技術選定や方針は ADR（理由付き）。決めきれない論点は QST に切り出し、決着を追記。
4. **ログ運用（中断耐性）**: `logs/RESUME.md`（現在地）を常に上書き最新化。経緯は日付ログ `YYYY-MM-DD.md` に追記。
5. **コミット粒度**: フェーズ/関門ごとにコミット。何をどの状態へ進めたかをメッセージに書く。
6. **改修は CR で起票**: 開発中の「こうしたい/直したい」は `change-request` スキルで `docs/changes/CR-###.md` に起票してから進める（size S/M/L で工程出し分け、フェーズごとに RRQ→人間OK→RVW）。単純なタスク追加は `task-intake` スキルで WBS へ。
7. **human/ は一次ソース（AI 不可侵）**: 人間の生プロンプト・メモは `docs/human/` に原文保存。AI は読み取りのみで、WSH/REQ のトレース根にする。
8. **夜間自走は暫定合意 🟦**: ユーザー不在時は provisional で先行してよいが、朝レビューで確定するまで verified にしない。自走範囲を RESUME と RRQ に残す。
9. **会話で詰めた内容は docs に反映してから進む**: チャットで固めた手順・比較・決定はそのまま実行せず、対応する成果物（REQ/ADR/TSK 等）に書いてビルドしてから先へ進める（文脈喪失の防止）。

## フェーズ別の手順

### F0. 基盤セットアップ
- `conventions.md` とテンプレ群を用意。`git init -b main`。最小 `.gitignore`。規約バージョンを記録。

### F1. 願い (WSH)
- 困りごと(As-Is)→ありたい姿(To-Be)で言語化。願いは少数で安定。各願いに `WSH-###`。成果物: `vision.md`。
- ゲート: 願いの個数・対象アクター・スコープ(やる/やらない)を合意。

### F2. 要件 (REQ)
- WSH を要件に分解。1要件1ファイル、`satisfies` で上流リンク、受入基準は Given/When/Then、MoSCoW で優先度。
- **レビュー関門**: requirement-review チェックリスト全項目で各 REQ をレビュー → `RVW-###` 作成 → 指摘反映 → `draft→reviewed`。NFR の抜けは新規 REQ として切り出す。
- 合意: ユーザー確認で `reviewed→agreed`。成果物: `requirements/REQ-###.md`、`reviews/RVW-###.md`。

### F3. アーキ決定 (ADR / QST)
- 設計の根になる選択を ADR 化。**定番の問い**: 技術スタック / データ保存先 / 外部サービス・AI の手段 / 秘匿情報の管理。
- 決めきれない論点は `QST-###` に切り出し、決着を追記して `resolved`、対応 ADR を `accepted`。

### F4. 設計 (DAT / FNC / FLW / SCR)
詳細は [design-method.md](./design-method.md)。要点:
- **データ(DAT)** ← 名詞、受入基準を制約に翻訳。 **機能(FNC)/フロー(FLW)** ← 動詞。
- **画面(SCR)** ← 品詞分解では出ない。アクターの動線＋CRUD定番形＋パイプライン段階から切り出し、**FNC↔SCR / REQ↔SCR のカバレッジ表で検算**。
- 各 REQ の `realized_by` に DAT/FNC/SCR/FLW を記入し**双方向トレース完成**（traceability.md）。
- **設計レビュー**: design-review チェックリストで RVW を残し `draft→reviewed→agreed`。
- 画面イメージは「デザインブリーフ」を作って外部ツール（Claude Design 等）に依頼してもよい。順序の鉄則: **設計を確定 → アプリ土台を作る → 実装へハンドオフ**。

### F5. 実装計画 (plan.md) ← タスクの前に必ず
設計(agreed)の後、TSK の前に薄い plan.md を作る。中身は既存への索引で済ませ、**マイルストン(DoD) / 歩く骨格 / 環境前提 / リスク**だけを足す。

### F6. タスク分解 (TSK)
plan を踏まえ、設計を実装単位に分解。各 TSK に `implements`(設計)・`satisfies`(REQ)・`depends_on`・`priority`・`status`。MVP=Must 優先。フェーズ＋依存で順序化。

### F7. 製造（実装）
TSK を依存順に実装。**まず歩く骨格(M1)を通す**→各機能を肉付け。タスク単位でブランチ→コミット。

### F8. 検証 (TST)
受入基準(Given/When/Then) を TST に落とし、自動テスト＋**目視確認**で合格を確認 → REQ/TSK を verified。

## このフローで「変わる所 / 変わらない所」

| 区分 | 変わる（プロジェクト固有） | 変わらない（再現可能） |
|---|---|---|
| F1 願い | 願いの内容 | 言語化の型（As-Is/To-Be、WSH付与） |
| F2 要件 | 要件の内容 | 分解・受入基準形式・**レビュー関門+RVW** |
| F3 決定 | 採用技術 | **問いの型**（スタック/保存先/AI/秘匿）と ADR/QST の記録 |
| F4 設計 | データ/画面の中身 | **導出ロジック**（名詞→データ等）と**カバレッジ検算** |
| F5 計画 | 技術詳細 | plan の薄い型（DoD/歩く骨格/環境前提） |
| 横断 | — | トレーサビリティ / ログ運用 / コミット規律 |

> **要件の中身以外はほぼ再現可能。** この表が「人が変えるべき所」を最小化する。

## 着手チェックリスト（各ゲート）
- [ ] F0: conventions＋templates＋git、規約バージョン記録
- [ ] F1: WSH 確定（個数/アクター/スコープ合意）→ commit＋RESUME
- [ ] F2: REQ 起草 → RVW 全項目レビュー → 反映 → reviewed → agreed → commit＋RESUME
- [ ] F3: ADR（スタック/保存先/AI/秘匿）accepted、未決は QST → commit＋RESUME
- [ ] F4: DAT/FNC/FLW/SCR 起草、realized_by 記入、カバレッジ検算、設計 RVW → commit＋RESUME
- [ ] F5: plan.md（マイルストンDoD・歩く骨格・環境前提）← TSK の前に必ず → commit＋RESUME
- [ ] F6: TSK 分解（implements/satisfies/depends_on/priority、MVP優先）→ commit＋RESUME
- [ ] F7: 製造（歩く骨格M1を最初に通す → 肉付け、タスク単位でコミット）
- [ ] F8: 検証（受入基準→TST、自動テスト＋目視確認 → verified）

## 改訂履歴
- 0.1 (2026-01-01): 初版。quiz_citizon の F0〜F8 を一般化。
