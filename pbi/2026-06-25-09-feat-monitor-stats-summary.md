# PBI-09: モニター統計サマリー表示

## ユーザーストーリー
**USMユーザーとして**、選択したモニターの「現在のPing・24h平均Ping・稼働率(24h/30d/90d)」を一目で確認したい、なぜなら **ダウンタイムの傾向をすばやく把握してサービス品質を判断できるから**

## ビジネス価値
- Uptime Kumaなどの競合が当然のように提供している統計情報をUSMでも確認できるようになる
- 「今ちょっとping高いけど傾向として問題か？」が数値で判断できる
- 稼働率(%)は顧客向けのSLA確認にも使える

---

## BDD受け入れシナリオ

```gherkin
Scenario: 稼働中モニターの統計サマリーを確認する
  Given www.araki.net モニターが有効でハートビートデータが蓄積されている
  When  ユーザーがモニターカードをクリックして右パネルを開く
  Then  Probe Logパネルの上部に統計サマリー行が表示される
  And   「現在のPing」「24h平均Ping」「稼働率 24h / 30d / 90d」が数値で表示される

Scenario: データが少ない場合（24h未満）の統計表示
  Given 登録直後のモニターでハートビートが5件しかない
  When  ユーザーがモニターカードをクリックして右パネルを開く
  Then  計算できる統計（例: 稼働率 24h）は表示され、データ不足の項目は「—」と表示される

Scenario: 全件DOWNのモニターの稼働率確認
  Given あるモニターの直近24hが全てDOWNである
  When  ユーザーがそのモニターを選択する
  Then  稼働率 24h が「0%」と表示される

Scenario: 稼働率1年分はデータ保持制約により非表示
  Given USMのDB保持期間は最大90日である
  When  ユーザーがどのモニターを選択しても
  Then  「稼働率 1年」の項目は表示されない（90d が上限）
```

---

## 受け入れ基準
- [ ] 右パネル（ProbeLog）の上部にStatsSummaryセクションが表示される
- [ ] 現在のPing: 最新ハートビートの `ping_ms`（DOWN時は「—」）
- [ ] 24h平均Ping: 直近24hのstatus=1のハートビートの `ping_ms` 平均（ms整数）
- [ ] 稼働率 24h: 直近24h内の全ハートビートに対するstatus=1の割合（%、小数第1位）
- [ ] 稼働率 30d: 直近30d同様
- [ ] 稼働率 90d: 直近90d同様
- [ ] データが0件の場合は全項目「—」
- [ ] 計算対象期間にデータがない場合は「—」（例: 稼働率30dはデータが30d未満でも計算可、0件のみ「—」）
- [ ] `computeStats()` は純粋関数として `src/dashboard/stats-logic.ts` に実装しVitest単体テストを書く

---

## テスト戦略（t_wadaスタイル）

### 単体テスト（`tests/stats-logic.test.ts`）
- 全UP: 稼働率100%、avg pingが正しく計算される
- 全DOWN: 稼働率0%、avg pingは null
- 混在 (5up/5down 直近24h): 稼働率50%
- 24h境界: ちょうど24h前のレコードは含む/含まない境界値
- 0件入力: 全項目nullを返す
- status=1だがping_ms=0: avgPingは0（nullではない）

### 統合テスト（不要）
純粋関数のため統合テストは省略。Dexieからのデータ取得は`useHeartbeats`が既にテスト済み。

### E2Eテスト（手動確認）
- 実際にモニターカードをクリックして統計が表示されることをブラウザで確認

---

## 実装アプローチ
- **Outside-In**: `stats-logic.ts`の単体テストを先に書いて失敗させ、次に実装
- **Red-Green-Refactor**: 各テストケースをTDDサイクルで通す

---

## 見積もり
**3pt** （ロジック1日 + UI 0.5日 + テスト 0.5日）

---

## 技術的考慮事項
- **依存**: PBI-01〜08 完了済み（heartbeats DBあり、ProbeLog.vue あり）
- **DB保持期間**: 90日が上限なので稼働率は24h/30d/90dのみ。1年は表示しない
- **パフォーマンス**: `useHeartbeats` が返す heartbeats (max 100,000件) を全走査する。90日分100,000件でも純粋JS配列フィルタは十分高速（< 5ms）
- **リアクティビティ**: `computeStats` は computed で wrap し、heartbeats が更新されると自動再計算

---

## 実装者向け注記

### 現状コードの確認（着手前に必ず実行）
```bash
grep -rn "computeStats\|StatsSummary\|avgPing\|uptimeRate" src/
# → 結果なし（未実装を確認済み）
```

### 実装手順

#### Step 1: `src/dashboard/stats-logic.ts` を新規作成
```typescript
export interface MonitorStats {
  currentPing: number | null   // 最新のping_ms (DOWN時null)
  avgPing24h: number | null    // 直近24hのstatus=1のavg ping_ms
  uptime24h: number | null     // 直近24hの稼働率% (0〜100)
  uptime30d: number | null
  uptime90d: number | null
}

export function computeStats(heartbeats: Heartbeat[]): MonitorStats
```

#### Step 2: `tests/stats-logic.test.ts` を先に書く（TDD）

#### Step 3: `src/dashboard/components/StatsSummary.vue` を新規作成
- props: `stats: MonitorStats`
- 横並びの数値カード5枚（現在Ping / 平均Ping 24h / 稼働率 24h / 30d / 90d）
- 数値が null の場合は「—」表示

#### Step 4: `ProbeLog.vue` に `StatsSummary` を組み込む
- `props` に `heartbeats` を追加（または親から stats を受け取る）
- Probe Logタイトル行の直下に `<StatsSummary :stats="stats" />` を挿入

### 落とし穴
- `heartbeats` の `time` はUnixタイムスタンプ(ms)。`Date.now() - 24*60*60*1000` との比較で24h以内を絞る
- 稼働率の分母は「その期間に存在するハートビート件数」（0件なら null を返す）
- `ping_ms` は DOWN 時に `0` or `undefined` になりうる。avgPing は `status === 1` のみを対象にする

---

## Definition of Done
- [ ] `tests/stats-logic.test.ts` の全テストがパスする
- [ ] `StatsSummary.vue` がProbeLogパネルに表示される
- [ ] 全BDDシナリオを手動で確認
- [ ] 既存テスト41件が引き続きパスする
- [ ] コードレビュー完了・リファクタリング完了
