# PBI: USP設定エクスポート — USPに監視設定を引き継げる

## ユーザーストーリー
開発者として、USMで設定した監視リストをJSONファイルとしてエクスポートしたい、なぜならUSPに引き渡すことで夜間・ブラウザ停止中も同じ設定で常時監視できるから

## ビジネス価値
- USMとUSPの設定を手動で二重管理せずに済む
- ブラウザ停止中の監視欠損をUSPで補完するための唯一のブリッジ

## BDD受け入れシナリオ

```gherkin
Scenario: 設定をエクスポートする
  Given "APIサーバー"（HTTP）と "auth.example.com"（DNS）の2件のモニターが登録されている
  And   USH設定（endpoint + api_key）が保存されている
  When  設定パネルの「USP用設定をエクスポート」ボタンを押す
  Then  "usm-config.json" がダウンロードされる
  And   JSONには monitors 配列に2件が含まれる
  And   JSONには ush オブジェクトが含まれる
  And   JSONの schema フィールドが "1" である

Scenario: USH設定なしでエクスポートする
  Given モニターが1件登録されているがUSH設定は未入力
  When  「USP用設定をエクスポート」ボタンを押す
  Then  "usm-config.json" がダウンロードされる
  And   JSONの ush フィールドは含まれない（または null）
```

## 受け入れ基準
- [ ] SettingsPanel の「USP用設定をエクスポート」ボタンでJSONダウンロードが始まる
- [ ] ダウンロードファイル名は `usm-config.json`
- [ ] JSON 形式は以下の通り:
  ```json
  {
    "schema": "1",
    "ush": { "endpoint": "...", "api_key": "..." },
    "monitors": [ { "id": 1, "name": "...", "type": "http", ... } ]
  }
  ```
- [ ] USH未設定の場合 `ush` キー自体を省略するか `null` にする
- [ ] エクスポートボタンはSettingsPanelの既存UIに追加する（新規ページ不要）

## テスト戦略（t_wadaスタイル）

### E2Eテスト（手動）
- 2件のモニターを追加してエクスポートし、JSONの内容を確認する

### 単体テスト（Vitest）
- `buildExportJson(monitors, settings)` 純粋関数のテスト
  - monitors が2件 → `monitors` 配列に2件
  - settings.ush あり → `ush` キーに値
  - settings.ush なし → `ush` キーが undefined / 省略される
  - `schema: "1"` が含まれる

## 実装アプローチ
- **依存PBI**: PBI-01（monitors DB + SettingsPanel の骨格）、PBI-06（USH設定）
- `buildExportJson` を純粋関数として切り出すことでテストが容易になる
- ダウンロードは `URL.createObjectURL(blob)` + 一時 `<a>` クリックのパターン

## 見積もり
2 SP

## 技術的考慮事項
- `URL.createObjectURL` はダウンロード後に `URL.revokeObjectURL` で解放する
- JSON は `JSON.stringify(data, null, 2)` で整形して出力する（人間が確認しやすいように）

## 実装者向け注記

### 現状コードの確認
```bash
grep -rn "exportForUsp\|usm-config\|createObjectURL" src/ 2>/dev/null
```

### 実装手順
1. `src/shared/export.ts` に `buildExportJson(monitors, ushConfig?)` を実装（テストファースト）
2. `src/dashboard/components/SettingsPanel.vue` に「エクスポート」ボタンを追加
3. ボタンクリック時に `db.monitors.toArray()` + `chrome.storage.local.get('settings')` → `buildExportJson` → blob ダウンロード

### 落とし穴
- SettingsPanel が `chrome.storage` を使っているため、テストは unit ではなく手動確認が現実的
- `buildExportJson` 自体は chrome API に依存しないため vitest でテスト可能

## Definition of Done
- [ ] 全BDDシナリオが手動確認済み（JSONファイルの中身を目視確認）
- [ ] `buildExportJson` の単体テストが PASS
- [ ] コードレビュー完了
