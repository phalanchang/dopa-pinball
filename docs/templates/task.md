---
id: TSK-001
title: <タスク名>
type: タスク
priority: Must               # MoSCoW: Must / Should / Could / Won't
size: M                      # 見積りサイズ: S / M / L（ポイント自動算出に使用）
tags: [tag1, tag2]           # 自由タグ（一覧でフィルタ対象）
status: todo                 # todo → doing → done
parent:                      # WBS 親タスク ID（空 or 省略でトップレベル）
start: 2026-06-28            # 予定開始日（ガント帯の左端 / YYYY-MM-DD）
due: 2026-07-02              # 予定終了日（ガント帯の右端 / YYYY-MM-DD）
started_at:                  # 実着手日時（YYYY-MM-DD または YYYY-MM-DD HH:MM）。経過バーの起点
done_at:                     # 完了日時（YYYY-MM-DD または YYYY-MM-DD HH:MM）。ポイント獲得日
implements: [FNC-001]        # 実装対象（FNC / SCR / DAT / FLW）
satisfies: [REQ-001]         # 最終的に満たす要件
depends_on: []               # 先行タスク
---

# TSK-001: <タスク名>

## ゴール
<完了の定義（DoD）。受入基準（REQ）にどう寄与するか>

## やること
- <作業項目>

## 関連
- 要件: REQ-### / 設計: FNC-###, SCR-###, DAT-### / 決定: ADR-###

> ポイントは `priority × size` で自動算出（Must=3/Should=2/Could=1/Won't=0 × S=1/M=2/L=3）。
> `status: done` かつ `done_at` を入れた時点で、その日に獲得ポイントとして台帳へ計上される。
