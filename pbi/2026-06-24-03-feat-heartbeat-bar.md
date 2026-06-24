# PBI: ハートビートバー — 90日の稼働履歴をひと目で把握できる

## ユーザーストーリー
開発者として、監視対象ごとに過去90日分の稼働状況をブロック形式で確認したい、なぜなら「今日の障害」だけでなく「先週も落ちていたか」を素早く把握できるから

## ビジネス価値
- Uptime Kumaと同等の視覚的な稼働率表示をブラウザ内で実現
- 稼働率（%）の数値も表示することでSLA確認ができる

## BDD受け入れシナリオ

```gherkin
Scenario: 稼働しているサービスのハートビートバーを見る
  Given "Example" モニターが7日間継続してUP状態のhearbeat記録がある
  When  ダッシュボードのモニターカードを確認する
  Then  過去7日分のブロックが全て緑色で表示される
  And   稼働率として "100.0% uptime" が表示される

Scenario: 一部ダウンがあるサービスを見る
  Given "Example" モニターの過去7日に1日だけDOWNの記録がある
  When  ダッシュボードのモニターカードを確認する
  Then  その1日のブロックが赤色、残りは緑色で表示される
  And   稼働率が 100% 未満の値で表示される

Scenario: 計測データがない日はグレーで表示される
  Given "Example" モニターが今日から登録され、過去データがない
  When  ダッシュボードのモニターカードを確認する
  Then  今日以前のブロックがグレーで表示される
  And   今日以降の計測済み分のみ緑/赤で表示される
```

## 受け入れ基準
- [ ] 90個のブロックが左（90日前）→ 右（今日）の順で並ぶ
- [ ] UP日: 緑（`bg-green-500`）、DOWN日: 赤（`bg-red-500`）、データなし日: グレー（`bg-gray-700`）
- [ ] 稼働率（データあり日のうちUP日の割合）を小数点1桁で表示する
- [ ] heartbeats の変更（新規追加）がリアクティブにバーに反映される（Dexie hook 経由）
- [ ] `HeartbeatBar.vue` コンポーネントは `heartbeats: Heartbeat[]` を props で受け取り、日次集計は内部で行う

## テスト戦略（t_wadaスタイル）

### E2Eテスト（手動）
- 監視を1日以上稼働させてバーにブロックが積み上がることを確認

### 単体テスト（Vitest / component test）
- `HeartbeatBar` の slots 計算ロジック（`heartbeats` → `slots` の computed）をユニットテスト
  - 全UP → slots が全て `'up'`
  - 1日でも DOWN → その日のスロットが `'down'`
  - 空配列 → 全スロットが `'empty'`
- `uptime` computed
  - UP 7件 / 全7件 → 100.0
  - UP 6件 / 全7件 → 85.7
  - 全 empty → null（表示しない）

## 実装アプローチ
- **依存PBI**: PBI-01（heartbeats テーブルにデータが入っている前提）
- `useHeartbeats(monitorId)` composable で90日分のデータを取得
- `HeartbeatBar.vue` はロジックを computed で完結させ、テストしやすくする

## 見積もり
3 SP

## 技術的考慮事項
- 依存: PBI-01 完了後
- 90日 = `90 * 24 * 60 * 60 * 1000` ms
- 日境界は `Date.now()` 基準のローリングウィンドウ（カレンダー日ではない）
- Dexie の `hook('creating')` でリアクティブ更新を実現（`liveQuery` よりシンプル）

## 実装者向け注記

### 現状コードの確認
```bash
grep -rn "HeartbeatBar\|heartbeat_bar\|slots" src/ 2>/dev/null
```

### 実装手順
1. `src/dashboard/composables/useHeartbeats.ts` を実装
2. `src/dashboard/components/HeartbeatBar.vue` を実装
3. `MonitorCard.vue` に `HeartbeatBar` を組み込む

### 落とし穴
- `flex-1` で90個のブロックを並べると画面幅によって潰れる。`min-w-0` または `flex gap-px` + `flex-1` で対処
- Dexie の hook は `creating` イベントのみ反応する。`db.heartbeats.hook('creating', callback)` は Vue コンポーネントのアンマウント時に解除すること（`onUnmounted` で `hook.unsubscribe()`）

## Definition of Done
- [ ] 全BDDシナリオが手動確認済み
- [ ] `npx vitest run` が全件 PASS（HeartbeatBar のロジックテスト含む）
- [ ] 実際に1日以上稼働したデータでバーが正しく表示されることを目視確認
- [ ] コードレビュー完了
