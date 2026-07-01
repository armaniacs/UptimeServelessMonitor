# PBI-27: グラフの線の太さを設定可能にする

## ユーザーストーリー
モニターユーザーとして、レスポンスタイムグラフの線の太さを変更したい、なぜならモニタリング対象数や画面サイズに応じて視認性を最適化したいから

## ビジネス価値
- モニター数が多い場合に線が細すぎると視認性が低下する
- 大画面では太い線、小画面では細い線と柔軟に対応可能
- ユーザーのカスタマイズ体験を向上させる

## BDD受け入れシナリオ

```gherkin
Scenario: グラフの線の太さを設定する
  Given ダッシュボードが表示されている
  When  設定パネルで「グラフ線太さ」を選択する
  Then  全モニターのレスポンスタイムグラフの線が選択した太さに変更される

Scenario: 線の太さのデフォルト値
  Given 設定を変更していない状態
  When  ダッシュボードを表示する
  Then  グラフの線はデフォルト太さ（3px）で表示される

Scenario: 線の太さの選択肢
  Given 設定パネルが開いている
  When  「グラフ線太さ」ドロップダウンを確認する
  Then  細い（1px）、標準（3px）、太い（5px）の3段階が選択できる
```

## 受け入れ基準
- [ ] `AppSettings` に `chart_line_width: number` フィールドが追加される
- [ ] デフォルト値は `3`（既存の動作を維持）
- [ ] 設定パネルに「グラフ線太さ」セレクトボックスが追加される
- [ ] 選択肢は `1 | 3 | 5` の3段階
- [ ] 設定変更後、ダッシュボードのグラフに即時反映される
- [ ] `ResponseTimeChart.vue` が props で `lineWidth` を受け取る
- [ ] 既存テストがパスする

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- 設定パネルで線太さを変更し、グラフに反映されることを確認

### 統合テスト
- `getSettings()` / `saveSettings()` が `chart_line_width` を正しく扱うこと
- `ResponseTimeChart` が `lineWidth` prop を Chart.js に渡すこと

### 単体テスト
- `buildChartData()` の変更なし（データロジック不変）
- `DEFAULT_SETTINGS` に `chart_line_width: 3` が含まれること

## 実装アプローチ

### Outside-In
1. E2Eテスト: 設定変更 → グラフ反映
2. 統合テスト: Settings パネル → storage → Chart コンポーネント
3. 単体テスト: 型定義・デフォルト値

### 実装手順
1. `src/shared/types.ts`: `AppSettings` に `chart_line_width: number` 追加
2. `src/shared/types.ts`: `DEFAULT_SETTINGS` に `chart_line_width: 3` 追加
3. `src/dashboard/components/SettingsPanel.vue`: 「グラフ線太さ」セレクトボックス追加
4. `src/dashboard/components/ResponseTimeChart.vue`: `lineWidth` prop を受け取り `borderWidth` に設定
5. `src/dashboard/components/MonitorCard.vue`: `ResponseTimeChart` に `lineWidth` を渡す
6. `src/dashboard/components/ProbeLog.vue`: `ResponseTimeChart` に `lineWidth` を渡す

### 落とし穴
- `SettingsPanel.vue` の `save()` 関数が手動で `AppSettings` オブジェクトを構築しているため、新しいフィールドを必ず追加すること
- `ResponseTimeChart` は `MonitorCard` と `ProbeLog` の2箇所で使用されるため、両方で props を渡すこと

## 見積もり
⭐（〜半日）

## 技術的考慮事項
- 依存関係: Chart.js（既に導入済み）
- テスタビリティ: Chart.js の `borderWidth` はオプションで制御可能
- 非機能要件: 設定変更は `chrome.storage.local` に永続化

## Definition of Done
- [ ] 全BDDシナリオが自動テストとして実装されパスする
- [ ] テストカバレッジが基準を満たす
- [ ] コードレビュー完了
- [ ] リファクタリング完了
- [ ] ドキュメント更新済み（CHANGELOG.md、PBI-00-pbi-index.md）
