# PBI: データ保持自動管理 — IndexedDBが無制限に肥大化しない

## ユーザーストーリー
開発者として、古い計測ログが自動的に削除されてほしい、なぜならブラウザのIndexedBDが無制限に肥大化してストレージを圧迫しないようにしたいから

## ビジネス価値
- 長期運用時のストレージ枯渇リスクを排除
- 削除ロジックをユーザーが意識せずに済む

## BDD受け入れシナリオ

```gherkin
Scenario: 90日より古いheatbeatsが自動削除される
  Given あるモニターに91日前のhearbeat記録が1件ある
  And   89日前のhearbeat記録が1件ある
  When  監視サイクルが実行される（pruneHeartbeats が呼ばれる）
  Then  91日前のレコードは削除されている
  And   89日前のレコードは残っている

Scenario: モニターあたり100,000件上限を超えた場合、古い方から削除される
  Given あるモニターに100,005件のhearbeat記録がある（新しい順に並んでいる）
  When  pruneHeartbeats が実行される
  Then  そのモニターのhearbeat件数は100,000件以下になっている
  And   残っているのは最新100,000件である

Scenario: 削除されるのはcleanup実行時のみ（監視チェックとは独立）
  Given pruneHeartbeats を手動で呼んでいない
  When  監視チェック1回分が実行される
  Then  hearbeat件数は1件増えるのみで削除は発生しない
```

## 受け入れ基準
- [ ] `pruneHeartbeats(db)` 関数が以下を実行する:
  1. `time < now - 90days` のレコードを全削除
  2. 各 monitor_id ごとに100,000件を超えたら古い順に超過分を削除
- [ ] `pruneHeartbeats` は Service Worker の監視サイクルの最後に呼ばれる（毎分1回）
- [ ] 削除はバックグラウンドで実行され、UIに影響しない
- [ ] 単体テストで境界値（90日ちょうど、100,000件ちょうど）が検証済み

## テスト戦略（t_wadaスタイル）

### E2Eテスト（手動）
- 手動でDBに100,001件を挿入してサイクルを走らせ、100,000件になることを確認

### 単体テスト（Vitest + fake-indexeddb）
- 91日前のレコード → 削除される
- 89日前のレコード → 残る
- 90日ちょうど（境界） → 残る（cutoff は `< 90days` ではなく `< 90days + 1ms` の仕様を決めること）
- 100,005件 → 5件削除されて100,000件になる
- 99,999件 → 削除なし
- 複数のモニターが混在している場合でも互いに影響しない

## 実装アプローチ
- **依存PBI**: PBI-01（DB スキーマ）
- `src/db/cleanup.ts` に `pruneHeartbeats` を実装
- `src/background/index.ts` の `runMonitoringCycle` の末尾で `await pruneHeartbeats(db)` を呼ぶ

## 見積もり
2 SP

## 技術的考慮事項
- `fake-indexeddb` を `tests/setup.ts` で `import 'fake-indexeddb/auto'` するとVitest環境でDexieが動く
- 100,001件の bulk insert はテストが遅くなるため、実際のテストでは10件程度に閾値を変えてテストするか、件数を減らして確認する方針でよい
- `bulkDelete(ids)` は Dexie 3.x で使用可能

## 実装者向け注記

### 現状コードの確認
```bash
grep -rn "pruneHeartbeats\|cleanup\|RETENTION" src/ 2>/dev/null
```

### 実装手順
1. `npm install -D fake-indexeddb`
2. `tests/setup.ts` に `import 'fake-indexeddb/auto'` を追加
3. `src/db/cleanup.ts` に `pruneHeartbeats` を実装（テストファースト）
4. `src/background/index.ts` の `runMonitoringCycle` 末尾で呼び出す

### 落とし穴
- Dexie の `where('time').below(cutoff).delete()` は O(n) スキャンになる。time にインデックスが必要（スキーマで `heartbeats: '++id, monitor_id, time'` を確認）
- `bulkDelete` に空配列を渡してもエラーにはならないが、念のため `toDelete.length > 0` を確認してから呼ぶ

## Definition of Done
- [ ] 全BDDシナリオが単体テストで PASS（手動は補助）
- [ ] 境界値（90日ちょうど、100,000件ちょうど）のテストが PASS
- [ ] コードレビュー完了
