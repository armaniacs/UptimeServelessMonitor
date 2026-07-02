# PBI-38: ステータスページと通知文言の i18n 化

## 背景

PBI-32 で UI 文字列の i18n 化基盤を導入したが、以下のコンポーネントは未実装のまま:

1. **ステータスページ** (`src/status/App.vue`)
   - ローカルステータスページ（PBI-16）の UI 文字列が日本語ハードコード
   - 例: 「監視対象がありません」「読み込み中...」など

2. **通知文言** (`src/background/notification.ts`)
   - DOWN 通知・回復通知のタイトル・本文が日本語ハードコード
   - Service Worker から `chrome.i18n.getMessage()` を使用して多言語対応

## ユーザーストーリー

- 日本語話者以外の USM ユーザーとして、ステータスページと通知が自分の言語で表示されてほしい
- 現状はステータスページと通知が日本語固定で、日本語を読めないユーザーは使用できない

## 受け入れ基準

- [x] `src/status/App.vue` の全ハードコードされた日本語文字列が `t()` 関数経由で参照されている
- [x] `src/background/notification.ts` の通知文言が `chrome.i18n.getMessage()` で取得されている
- [x] `_locales/ja/messages.json` と `_locales/en/messages.json` に必要なメッセージキーが追加されている
- [x] 日本語・英語の両方でステータスページと通知が正しく表示される
- [x] テストが追加され、パスする

## 実装方針

### ステータスページ (`src/status/App.vue`)

1. `src/shared/i18n.ts` の `t()` 関数をインポート
2. ハードコードされた日本語文字列を `t('key')` に置換
3. メッセージキーを追加:
   - `status_title`: ステータスページのタイトル
   - `status_loading`: 読み込み中
   - `status_noMonitors`: 監視対象がありません
   - その他、ステータスページ固有の文字列

### 通知文言 (`src/background/notification.ts`)

1. `chrome.i18n.getMessage()` を直接使用（`t()` 関数は Service Worker でも使用可能）
2. 通知文言を関数化して多言語対応:
   - `getDownNotificationTitle(monitorName: string): string`
   - `getDownNotificationBody(monitorName: string, message: string): string`
   - `getRecoveryNotificationTitle(monitorName: string): string`
   - `getRecoveryNotificationBody(monitorName: string): string`
3. メッセージキーを追加:
   - `notification_downTitle`: DOWN 通知タイトル
   - `notification_downBody`: DOWN 通知本文
   - `notification_recoveryTitle`: 回復通知タイトル
   - `notification_recoveryBody`: 回復通知本文

### テスト

1. `tests/unit/status-page.test.ts`（新規作成または既存ファイルを拡張）
   - ステータスページの文字列が `t()` 経由で参照されていることを確認
2. `tests/unit/notification.test.ts`
   - 通知文言関数が正しい多言語文字列を返すことを確認

## 見積もり

⭐⭐（中、1日）

- ステータスページの文字列置換: 2-3時間
- 通知文言の関数化: 2-3時間
- テスト追加: 2-3時間

## 依存関係

- PBI-32（i18n 基盤）が完了済み

## Definition of Done

- [x] 全受け入れ基準が満たされている
- [x] テストが追加され、パスする
- [x] `pbi/00-pbi-index.md` が更新されている
- [x] コミットされている
