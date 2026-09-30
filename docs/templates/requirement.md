---
id: REQ-001
title: <要件タイトル>
type: 機能要件                 # 機能要件 / 非機能要件
satisfies: [WSH-001]             # 上流: 満たす願い（必須）
actors: [ACT-001]               # 対象の登場人物
priority: Must                 # MoSCoW: Must / Should / Could / Won't
status: draft                  # draft → agreed → built → verified
realized_by: []                # 下流: 設計フェーズで SCR-/FNC-/DAT-/FLW- を追記
---

# REQ-001: <要件タイトル>

## ストーリー
ACT-001 として、<目的>のために、<やりたいこと>をしたい。

## 説明
<補足。背景・制約・スコープの境界など。「やらないこと」もここに書いてよい>

## 受入基準
<!-- 試験フェーズ（TST-）はここを検証しに来る。満たせば要件達成 -->
<!-- [x] は試験で確認できた（verified）時点で付ける。reviewed 段階は [ ] のままが正しい -->
<!-- 起草の後、reviewed に進める前に requirement-review-checklist でレビューし RVW 記録を残す -->
<!-- 設計に依存して決まる値（既定値・方式等）は QST に切り出すか「設計で確定」と明記 -->
- [ ] Given <前提> When <操作> Then <結果>
- [ ] Given <前提> When <操作> Then <結果>

## メモ / 未決
- <決めきれない点があれば QST-### として切り出す>

---

<!-- ↓ 記入例（実プロジェクトでは別ファイルにせず、この形で REQ-002.md などを作る） -->
<!--
---
id: REQ-001
title: 次にやる作業をキャラクターが提示する
type: 機能要件
satisfies: [WSH-001]
actors: [ACT-001]
priority: Must
status: draft
realized_by: []
---

# REQ-001: 次にやる作業をキャラクターが提示する

## ストーリー
ACT-001（開発者本人）として、迷わず手を動かし始めるために、次に着手すべきタスクをキャラクターに提示してほしい。

## 受入基準
- [ ] Given 未完了タスクが1件以上ある When アプリを開く Then 最優先タスクが1件、キャラクターのセリフ付きで表示される
- [ ] Given 未完了タスクが0件 When アプリを開く Then 「今日はやることがない」旨がねぎらいと共に表示される
-->
