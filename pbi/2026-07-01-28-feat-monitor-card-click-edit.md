# PBI-28: モニターカードの名前/URLエリアクリックで編集モーダルを開く

## ユーザーストーリー
モニターユーザーとして、モニターカードの名前やURLをクリックして編集モーダルを開きたい、なぜなら編集ボタン（鉛筆アイコン）を探す手間を省き、直感的に設定を修正したいから

## ビジネス価値
- 編集操作の discoverability が向上する
- ユーザーの操作効率が上がる（クリック1回で編集可能に）
- 既存の「カードクリック → Probe Log」操作との共存が必要

## BDD受け入れシナリオ

```gherkin
Scenario: モニター名をクリックして編集モーダルを開く
  Given ダッシュボードにモニターカードが表示されている
  When  モニター名（太字テキスト）をクリックする
  Then  編集モーダル（AddMonitorModal）が開く

Scenario: モニターURLをクリックして編集モーダルを開く
  Given ダッシュボードにモニターカードが表示されている
  When  モニターURL（灰色テキスト）をクリックする
  Then  編集モーダル（AddMonitorModal）が開く

Scenario: カードの他のエリアをクリックしてProbe Logを開く
  Given ダッシュボードにモニターカードが表示されている
  When  カードの名前/URL以外のエリアをクリックする
  Then  右カラムにProbe Logが表示される

Scenario: 鉛筆アイコンの編集は引き続き動作する
  Given ダッシュボードにモニターカードが表示されている
  When  鉛筆アイコン（✎）をクリックする
  Then  編集モーダル（AddMonitorModal）が開く
```

## 受け入れ基準
- [ ] モニター名（`<h3>` タグ）クリックで `edit` イベントが発火する
- [ ] モニターURL（`<p>` タグ）クリックで `edit` イベントが発火する
- [ ] 名前/URL エリア以外のクリックは従来通り `select` イベント（Probe Log）を発火する
- [ ] 鉛筆アイコンの編集は引き続き動作する
- [ ] 名前/URL エリアに `cursor: pointer` が適用される
- [ ] 名前/URL エリアにホバー時の視覚フィードバック（色変化等）がある
- [ ] 既存テストがパスする

## テスト戦略（t_wadaスタイル）

### E2Eテスト
- モニター名クリック → 編集モーダルが開くことを確認
- カード背景クリック → Probe Log が表示されることを確認

### 統合テスト
- `MonitorCard` の `edit` イベントが正しく発火すること
- `MonitorList` の `onEdit` ハンドラが正しく動作すること

### 単体テスト
- イベント伝播の制御（`@click.stop` の適用範囲）

## 実装アプローチ

### Outside-In
1. E2Eテスト: 名前クリック → 編集モーダル
2. 統合テスト: MonitorCard → MonitorList のイベント伝播
3. 単体テスト: クリックハンドラ

### 実装手順
1. `src/dashboard/components/MonitorCard.vue`:
   - モニター名（`<h3>`）に `@click.stop="emit('edit', monitor.id!)"` を追加
   - モニターURL（`<p>`）に `@click.stop="emit('edit', monitor.id!)"` を追加
   - 名前/URL エリアに `cursor-pointer` クラスを追加
   - ホバー時の色変化（`hover:text-blue-400` 等）を追加

### 落とし穴
- `@click.stop` を使うことで、親の `select` イベント（Probe Log 開く）が発火しないように制御する
- 既存の `<div @click.stop>` で囲まれた鉛筆アイコンとの競合に注意

## 見積もり
⭐（〜半日）

## 技術的考慮事項
- 依存関係: なし（既存の Vue イベントハンドリング）
- テスタビリティ: Vue Test Utils でイベント発火を検証
- 非機能要件: UI の一貫性（ホバー演出の統一）

## Definition of Done
- [ ] 全BDDシナリオが自動テストとして実装されパスする
- [ ] テストカバレッジが基準を満たす
- [ ] コードレビュー完了
- [ ] リファクタリング完了
- [ ] ドキュメント更新済み（CHANGELOG.md、PBI-00-pbi-index.md）
