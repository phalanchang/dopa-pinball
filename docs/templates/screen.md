---
id: SCR-001
title: <画面名>
type: 画面
realizes: [REQ-001]              # 上流: この画面が満たす要件
status: draft                    # draft → reviewed → agreed → built → verified
source:                          # 元データ（Claude Design 出力の共有URL / HTML パス 等）
---

# SCR-001: <画面名>

## 目的
<この画面でユーザーが達成すること>

## 主要素
- <主要な UI 要素 / 表示するデータ（DAT）/ 操作（REQ）>

## 状態
- 空 / 読み込み中 / 失敗 の表示（該当する場合）

## 画面イメージ（ワイヤーフレーム）
<!-- 設計段階のラフでOK。インライン SVG（class="wireframe"）で自己完結。正確さより見通し優先。 -->

<svg class="wireframe" viewBox="0 0 640 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="<画面名>のワイヤーフレーム">
  <rect x="1" y="1" width="638" height="298" fill="#ffffff" stroke="#d0d7de"/>
  <text x="16" y="26" font-size="15" font-weight="700" fill="#24292f">&lt;画面名&gt;</text>
  <rect x="16" y="44" width="608" height="240" rx="8" fill="#fbfcfd" stroke="#e1e4e8"/>
  <text x="300" y="170" font-size="12" fill="#8b949e" text-anchor="middle">ここに主要素を配置（ラフでOK）</text>
</svg>

<p class="wireframe-cap">※ 設計段階のラフイメージ（正確な配置ではありません）。</p>

## 対応要件・データ
- 満たす要件: REQ-###
- 表示/操作するデータ: DAT-###

## 証跡
- プロトタイプ: <HTML / 共有URL>
- スクショ: <assets/SCR-00X-*.png 等（任意）>
