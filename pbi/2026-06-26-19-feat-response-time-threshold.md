# PBI-19: レスポンスタイム閾値アラート

## ユーザーストーリー
**USMユーザーとして**、レスポンスタイムが設定した閾値を超えたときにDOWNとして記録・通知したい、なぜなら **HTTPステータスが200でもサービスが遅すぎる場合は実質的にダウンと同義だから**

## ビジネス価値
- 「繋がるが遅い」状態の検知が可能になる
- SLAの応答時間要件違反を自動検知できる

---

## BDD受け入れシナリオ

```gherkin
Scenario: レスポンスが閾値内 → UP
  Given モニターの max_response_ms が 3000 に設定されている
  When  レスポンスタイムが 1200ms だった
  Then  heartbeat.status = 1 で記録される

Scenario: レスポンスが閾値超過 → DOWN
  Given モニターの max_response_ms が 3000 に設定されている
  When  レスポンスタイムが 4500ms だった（HTTPは200返却）
  Then  heartbeat.status = 0 で記録される
  And   message に "response too slow: 4500ms > 3000ms" が含まれる

Scenario: 閾値未設定（0）のときは閾値チェックしない
  Given モニターの max_response_ms が 0（未設定）
  When  レスポンスタイムが 9999ms だった
  Then  HTTPステータスのみで判定し閾値チェックはしない
```

---

## 受け入れ基準
- [ ] `Monitor` に `max_response_ms: number`（デフォルト: 0 = 無制限）が追加される
- [ ] `checkHttp` のレスポンス後に `ping_ms > max_response_ms` のとき status を 0 に変更する
- [ ] `AddMonitorModal.vue` / `EditMonitorModal.vue` に「最大レスポンスタイム (ms)」入力欄を追加する（0=無制限と表示）
- [ ] DB バージョンアップ（`max_response_ms` フィールド追加）
- [ ] keyword / json_query タイプでも同様に閾値チェックを適用する

## テスト戦略
### 単体テスト（`tests/unit/monitor.test.ts` に追記）
- ping_ms ≤ max_response_ms → status 変化なし
- ping_ms > max_response_ms → status=0 に上書き
- max_response_ms=0 → チェックしない

## 技術的考慮事項
- 閾値チェックは `background/index.ts` の `runMonitor` 内で fetch 後に適用するのが最もシンプル
- `checkHttp` 自体は変更せず、呼び出し元で結果を加工する方が責務が明確

## 実装手順
1. `types.ts`: `Monitor` に `max_response_ms` 追加
2. `db/schema.ts`: version up
3. `background/index.ts`: `runMonitor` 内で閾値超過チェック追加
4. テスト追加
5. `AddMonitorModal.vue` / `EditMonitorModal.vue`: 入力欄追加

## Definition of Done
- [ ] 単体テスト全パス
- [ ] 既存テスト全パス
- [ ] 閾値超過でDOWN記録・通知が届く
