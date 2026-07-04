# PBI-45: 未翻訳文字列の i18n 対応

## 背景

Checking Team レビュー（i18n Expert: 70/100）で Medium 指摘。

## 問題

PBI-32 と PBI-38 で主要コンポーネントの i18n 化を実施したが、以下のコンポーネントにハードコードされたユーザー表示文字列が残っている:

- `src/dashboard/components/ProbeLog.vue`: `"レスポンスタイム"` (49), `"Probe Log"` (54), `"まだデータがありません"` (65)
- `src/dashboard/components/ResponseTimeChart.vue`: `"計測データなし"` (86)
- `src/dashboard/components/HeartbeatBar.vue`: `"90 days ago"` (30), `"% uptime"` (31), `"Today"` (32)
- `src/dashboard/App.vue`: `"Uptime Serverless Monitor"` (12), `"← 戻る"` / `"設定"` (17)

これらは chrome.i18n の対象外となり、ja 以外のロケールでも日本語/英語固定で表示される。グローバル展開時のローカライズ漏れとなる。

## 目標

すべてのユーザー表示文字列を `t()` 関数経由で参照するように移行する。

## 受け入れ基準

- [ ] `ProbeLog.vue` の全ハードコード文字列が `t()` 経由になる
- [ ] `ResponseTimeChart.vue` の全ハードコード文字列が `t()` 経由になる
- [ ] `HeartbeatBar.vue` の全ハードコード文字列が `t()` 経由になる
- [ ] `dashboard/App.vue` の全ハードコード文字列が `t()` 経由になる
- [ ] `_locales/ja/messages.json` と `_locales/en/messages.json` に必要なキーが追加される
- [ ] 既存の全テストが引き続きパスする

## 実装方針

1. 各コンポーネントに `import { t } from '@/shared/i18n'` を追加
2. ハードコード文字列を `t('key')` に置換
3. メッセージキーを `_locales/*/messages.json` に追加

## 見積もり

⭐（小、〜半日）

## Definition of Done

- [ ] 全受け入れ基準が満たされている
- [ ] テストが追加され、パスする
- [ ] `pbi/00-pbi-index.md` が更新されている
