# PBI-17: メンテナンス期間設定

## ユーザーストーリー
**USMユーザーとして**、定期メンテナンス時間帯はDOWN通知を抑制したい、なぜなら **計画的なメンテナンス中に誤報アラートが届くのを避けたいから**

## ビジネス価値
- 計画停止中の誤報通知をゼロにできる
- Uptime Kumaのメンテナンス機能と同等の体験

---

## BDD受け入れシナリオ

```gherkin
Scenario: メンテナンス期間中はDOWN通知を送らない
  Given 毎週日曜 02:00〜04:00 がメンテナンス期間として設定されている
  When  日曜 03:00 にモニターが DOWN を検知する
  Then  heartbeat は DOWN として記録される（データは残す）
  And   Chrome通知は送信されない

Scenario: メンテナンス期間外ではDOWN通知を送る
  Given 同じメンテナンス設定がある
  When  月曜 10:00 にモニターが DOWN を検知する
  Then  heartbeat は DOWN として記録される
  And   Chrome通知が送信される

Scenario: 一時的なメンテナンス（単発）を設定する
  Given 2026-07-01 10:00〜12:00 の単発メンテナンスが設定されている
  When  その時間帯にDOWNが検知される
  Then  通知が抑制される
  And   時間帯を過ぎると自動的にメンテナンスが終了する
```

---

## 受け入れ基準
- [ ] `Maintenance` インターフェースを `types.ts` に追加する
  - `id?: number`
  - `title: string`
  - `monitor_ids: number[]`（空 = 全モニター対象）
  - `type: 'recurring' | 'once'`
  - 繰り返しの場合: `weekdays: number[]`（0=日〜6=土）, `start_time: string`（"HH:MM"）, `duration_minutes: number`
  - 単発の場合: `start_at: number`（Unix ms）, `end_at: number`
- [ ] `db/schema.ts` に `maintenances` テーブルを追加する
- [ ] `background/index.ts` の通知送信前に「現在メンテナンス中か」をチェックする
- [ ] `SettingsPanel.vue` または専用の `MaintenancePanel.vue` でメンテナンス設定UIを提供する
- [ ] メンテナンス中のモニターカードにはアイコンで明示する

## テスト戦略
### 単体テスト（`tests/unit/maintenance.test.ts`）
- 現在時刻がrecurring期間内 → isInMaintenance=true
- 現在時刻がrecurring期間外 → isInMaintenance=false
- 単発メンテナンスの開始前・期間中・終了後
- monitor_ids 指定ありの場合のフィルタリング

## 技術的考慮事項
- `isInMaintenance(maintenance, monitorId, now)` を純粋関数として実装してテストしやすくする
- DB version 3 が必要（maintenances テーブル追加）

## 実装手順
1. `types.ts`: `Maintenance` インターフェース追加
2. `db/schema.ts`: version 3、`maintenances: '++id'` 追加
3. `tests/unit/maintenance.test.ts`: 先書き
4. `src/background/maintenance.ts`: `isInMaintenance()` 実装
5. `background/index.ts`: 通知前チェック追加
6. `MaintenancePanel.vue` or `SettingsPanel.vue` 拡張: UI追加

## Definition of Done
- [ ] 単体テスト全パス
- [ ] 既存テスト全パス
- [ ] メンテナンス設定UIからrecurring/once両方設定できる
- [ ] メンテナンス期間中に通知が抑制される
