# PBI-33: フォーム入力にラベルを追加（アクセシビリティ対応）

> **背景**: check-0_5_0 レビュー（Accessibility Advocate）で High 指摘。v1.0 リリース条件。

## ユーザーストーリー

スクリーンリーダー利用者として、モニター追加・編集フォームの各入力項目の目的を理解したい、なぜなら現状 `placeholder` のみで `<label>` や `aria-label` がなく、スクリーンリーダーでは入力欄の目的が読み上げられず操作不能だからだ。

## ビジネス価値

- 視覚障害を持つユーザーも監視モニターの追加・編集という中核操作ができるようになる
- WCAG（Web Content Accessibility Guidelines）の基本要件（フォームラベル）を満たす

---

## BDD 受け入れシナリオ

```gherkin
Scenario: スクリーンリーダーがモニター名入力欄のラベルを読み上げる
  Given AddMonitorModal を開いている
  When  スクリーンリーダーでモニター名入力欄にフォーカスする
  Then  "モニター名" 等、入力欄の目的を示すラベルが読み上げられる

Scenario: モニタータイプ選択セレクトボックスにラベルが関連付けられている
  Given AddMonitorModal を開いている
  When  スクリーンリーダーでタイプ選択セレクトにフォーカスする
  Then  "モニタータイプ" 等のラベルが読み上げられる

Scenario: 全ての必須入力フィールドにラベルまたはaria-labelが存在する
  Given AddMonitorModal のDOM構造を検証する
  When  全 input / select 要素を走査する
  Then  各要素が <label for> で関連付けられているか aria-label を持つ
```

## 受け入れ基準

- [x] `AddMonitorModal.vue` の全 `input` / `select` 要素に `<label for>` または `aria-label` が付与されている
- [x] `SettingsPanel.vue` 等、他のフォームを持つコンポーネントも同様に対応する
- [x] placeholder は補助情報として残し、ラベルの代替にしない
- [x] フォームラベル関連の違反がゼロになる（`getByLabelText` 相当のテストで検証）

## テスト戦略（t_wadaスタイル）

### 統合テスト
- `@testing-library/vue` 等で `getByLabelText()` を使い、各入力欄がラベル経由でアクセス可能であることを検証

### 単体テスト
- 該当なし（マークアップ検証が中心）

### E2Eテスト（オプション）
- Playwright + axe-core によるアクセシビリティスキャン（[[playwright-best-practices]] のアクセシビリティテストパターンを参照）

## 実装アプローチ

- **Outside-In**: `getByLabelText()` を使ったテストを先に書き、失敗を確認してから `<label>` / `aria-label` を追加
- 視覚的レイアウトを崩さないよう、`<label>` を `sr-only`（視覚的に隠すが読み上げ可能）にするか、既存デザインに統合するかを判断

## 見積もり

⭐（小、半日）

## 技術的考慮事項

- 依存関係: テストに `@testing-library/vue` を使う場合は導入確認（未導入なら追加検討、または axe-core を Vitest 環境に組み込む）
- 非機能要件: 既存の視覚デザインを変更しない範囲で対応する

## 実装者向け注記

### 現状コードの確認

```bash
grep -c "aria-label\|<label" src/dashboard/components/AddMonitorModal.vue  # 現状ゼロであることを確認済み
grep -n "placeholder" src/dashboard/components/AddMonitorModal.vue
```

### 実装手順

1. `AddMonitorModal.vue:113-238` の各 `input`/`select` を洗い出す
2. 各要素に対応する `<label for="id">` を追加するか `aria-label` を付与する
3. 視覚デザインを崩す場合は `sr-only` クラス（CSS で視覚的に隠す）を検討
4. `SettingsPanel.vue` 等、他のフォームコンポーネントも同様に確認・対応
5. テスト追加

### 落とし穴

- `id` の重複に注意（モーダルが複数箇所で使われる場合、動的な `id` 生成が必要になることがある）
- `aria-label` だけで済ませると視覚ユーザー向けのラベル表示改善機会を逃す。可能な限り visible な `<label>` を優先する

## Definition of Done

- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] `AddMonitorModal.vue`, `SettingsPanel.vue`, `MaintenancePanel.vue` の全フォーム要素にラベルが付与されている
- [x] `pbi/00-pbi-index.md` 更新済み
