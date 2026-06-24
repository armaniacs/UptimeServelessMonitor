# PBI: レスポンスタイムグラフ — 応答速度の劣化傾向を確認できる

## ユーザーストーリー
開発者として、監視対象のレスポンスタイムの推移を折れ線グラフで確認したい、なぜなら「今は返ってくるが遅くなってきている」という劣化を早期に発見できるから

## ビジネス価値
- 死活（UP/DOWN）だけでなく「遅延」も可視化することで障害予兆を検出できる

## BDD受け入れシナリオ

```gherkin
Scenario: レスポンスタイムグラフを表示する
  Given "APIサーバー" モニターが1時間稼働しており60件のhearbeat記録がある
  When  ダッシュボードのモニターカードを確認する
  Then  横軸が時刻、縦軸がms の折れ線グラフが表示される
  And   DOWNだった時間帯のデータ点は除外されている

Scenario: データが0件の場合
  Given "APIサーバー" モニターが追加直後でhearbeat記録がない
  When  ダッシュボードのモニターカードを確認する
  Then  グラフエリアは空（またはデータなしメッセージ）で表示される
```

## 受け入れ基準
- [ ] Chart.js の line チャートで描画する
- [ ] status=1 (UP) の heartbeats のみをプロット対象にする
- [ ] 最新200件に絞ってプロットする（大量データ時のパフォーマンス確保）
- [ ] X軸は時刻（`chartjs-adapter-date-fns` で time scale）、Y軸は ms
- [ ] heartbeats が追加されたらグラフがリアクティブに更新される
- [ ] グラフの背景は既存のダークテーマ（`bg-gray-950`）に合わせた配色

## テスト戦略（t_wadaスタイル）

### E2Eテスト（手動）
- 1時間稼働後にグラフがプロットされることを目視確認

### 単体テスト（Vitest）
- `ResponseTimeChart` に渡す `data` 生成ロジック
  - status=0 の heartbeat は除外される
  - 200件を超えた場合は最新200件のみ
  - `{ x: time, y: ping_ms }` の形式になっている

## 実装アプローチ
- **依存PBI**: PBI-01（heartbeats データ）、PBI-03（useHeartbeats composable）
- `ResponseTimeChart.vue` は `heartbeats: Heartbeat[]` props を受け取り Chart.js で描画

## 見積もり
2 SP

## 技術的考慮事項
- 依存パッケージ: `chart.js`, `chartjs-adapter-date-fns`, `date-fns`
- Chart.js はツリーシェイクのため必要なコンポーネントのみ個別 register する
- `onMounted` + `watch` でグラフを再生成（destroy → create）する

## 実装者向け注記

### 現状コードの確認
```bash
grep -rn "ResponseTimeChart\|Chart\|chart.js" src/ 2>/dev/null
```

### 実装手順
1. `npm install chart.js chartjs-adapter-date-fns date-fns`
2. `src/dashboard/components/ResponseTimeChart.vue` を実装
3. `MonitorCard.vue` に組み込む

### 落とし穴
- Chart.js v4 は `import { Chart, ... } from 'chart.js'` で個別 import + `Chart.register(...)` が必要
- `canvas` 要素の `height` 属性を固定しないと親の高さに引っ張られて潰れる（`height="120"` を指定）
- `chart.destroy()` を呼ばずに再生成するとメモリリークとコンソール警告が出る

## Definition of Done
- [ ] 全BDDシナリオが手動確認済み
- [ ] データ生成ロジックの単体テストが PASS
- [ ] コードレビュー完了
