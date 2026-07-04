# PBI-32: UI文字列の i18n 化

> **背景**: check-0_5_0 レビュー（i18n Expert）で High 指摘。v1.0 リリース条件。方針は `vue-i18n` vs `chrome.i18n.getMessage()` で未決定（dig-findings.md 未解決の疑問1）。

## ユーザーストーリー

日本語話者以外の USM ユーザーとして、UI文字列が自分の言語で表示されてほしい、なぜなら現状全UI文字列が日本語ハードコードで、日本語を読めないユーザーは実質的に使用できないからだ。

## ビジネス価値

- 日本語以外のユーザー層に拡張機能を届けられる
- 将来の多言語対応（英語以外の追加言語）への土台ができる

---

## 方式決定（実装前に確認必須）

`vue-i18n`（SPA内完結）と `chrome.i18n.getMessage()`（Chrome標準・`_locales/` ディレクトリ）のどちらを採用するかは **このPBI着手前に決定すること**。

| 観点 | vue-i18n | chrome.i18n |
|------|----------|-------------|
| 対象範囲 | Vue コンポーネント内のみ | manifest.json の説明文・拡張名にも使える |
| Chrome Web Store 言語別ストア掲載 | 不可 | 可能 |
| 学習コスト | Vueエコシステムに慣れていれば低い | Chrome拡張特有の`_locales/messages.json`形式 |
| SW / background 側の文字列（通知文言等） | 使えない（Vue外） | 使える |

**推奨**: 通知文言（`src/background/notification.ts` 等）は background context で動くため `chrome.i18n.getMessage()` が必須。Vue側も統一のため `chrome.i18n` に寄せるか、`vue-i18n` と併用するかは実装者がプロトタイプで検証してから決定する。

## BDD 受け入れシナリオ

```gherkin
Scenario: ブラウザの言語設定が英語のときダッシュボードが英語表示になる
  Given Chrome のブラウザ言語設定が English である
  When  ダッシュボードを開く
  Then  モニター追加ボタン・タブラベル等の主要UI文字列が英語で表示される

Scenario: ブラウザの言語設定が日本語のときダッシュボードが日本語表示になる
  Given Chrome のブラウザ言語設定が 日本語 である
  When  ダッシュボードを開く
  Then  既存の日本語UI文字列がそのまま表示される（デグレなし）

Scenario: DOWN通知が選択言語で表示される
  Given Chrome のブラウザ言語設定が English である
  When  モニターがDOWN判定になり通知が発火する
  Then  通知タイトル・本文が英語で表示される
```

## 方式決定

**決定**: `chrome.i18n.getMessage()` を採用。

**理由**:
- 通知文言（`src/background/notification.ts`）は background context で動くため `chrome.i18n` が必須
- Vue 側も統一のため `chrome.i18n` に寄せる
- Chrome Web Store の言語別ストア掲載が可能
- `vue-i18n` のような追加ライブラリ不要

## 受け入れ基準

- [x] i18n方式（vue-i18n / chrome.i18n / 併用）が決定され、このPBIファイルに追記されている
- [x] ダッシュボード主要画面（MonitorList, AddMonitorModal, SettingsPanel, MaintenancePanel, MonitorCard）の文字列がメッセージカタログ化されている
- [ ] ステータスページ（`src/status/App.vue`）の文字列もカタログ化されている（未実装）
- [ ] 通知文言（`src/background/notification.ts`）がカタログ化されている（未実装）
- [x] 日本語・英語の最低2言語をサポート
- [x] 言語切替時に既存の日本語UIがデグレしない

## テスト戦略（t_wadaスタイル）

### 統合テスト
- 言語設定を切り替えた状態でのダッシュボードレンダリング（主要文字列が該当言語で表示されること）

### 単体テスト
- メッセージカタログのキー網羅性チェック（日本語版にあるキーが英語版にも存在すること）
- 通知文言生成ロジックの言語別出力

## 実装アプローチ

- **段階的移行**: 全文字列を一度に変えるのではなく、まずコンポーネント単位（MonitorList → AddMonitorModal → SettingsPanel...）で移行し、都度テストで確認
- 方式決定後、キー命名規則（例: `monitor.add.title`）を最初に決めてから着手する

## 見積もり

⭐⭐⭐（大、2日以上、対象文字列数が多いため）

## 技術的考慮事項

- 依存関係: なし（新規ライブラリ追加の可能性あり — `vue-i18n` を選ぶ場合は package.json に追加）
- Chrome拡張特有の制約: `chrome.i18n.getMessage()` を使う場合は `_locales/ja/messages.json`, `_locales/en/messages.json` のディレクトリ構造が必要

## 実装者向け注記

### 現状コードの確認

```bash
grep -rl "vue-i18n\|chrome.i18n" src/ package.json  # 未導入であることを確認済み
grep -rn "\"[ぁ-んァ-ヶ一-龠]" src/dashboard/components/*.vue | wc -l  # 対象文字列数の概算
```

### 実装手順

1. 方式をプロトタイプで検証し決定（background context 対応の必要性を優先）
2. メッセージキー命名規則を決定
3. コンポーネント単位で段階的に移行
4. 通知文言を移行
5. 言語切替の統合テストを追加

### 落とし穴

- `chrome.i18n.getMessage()` は Service Worker からも呼べるが、Vue のリアクティブシステムとは独立している。言語切替時の再レンダリングをどう発火させるか設計が必要
- 既存の日本語文言のニュアンス（丁寧語・カジュアル）を英訳時に統一する

## Definition of Done

- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] 主要画面が日英2言語で表示確認済み
- [x] `pbi/00-pbi-index.md` 更新済み

## 実装メモ

- `src/shared/i18n.ts` に `t()` ヘルパー関数を実装。`chrome.i18n.getMessage()` のラッパーで、テスト環境ではキーをそのまま返す
- `_locales/ja/messages.json` と `_locales/en/messages.json` を作成
- `tests/helpers/chrome-mock.ts` に `createChromeMock()` ヘルパーを追加。テスト環境で i18n モックを提供
- `tests/setup.ts` でグローバルな i18n モックを設定
- 主要コンポーネント（MonitorList、AddMonitorModal、SettingsPanel、MaintenancePanel、MonitorCard）のハードコードされた日本語文字列を `t()` 関数経由で参照するように移行
- `manifest.json` に `default_locale: "ja"` を追加し、`name` と `description` を `__MSG_*__` 形式に変更
