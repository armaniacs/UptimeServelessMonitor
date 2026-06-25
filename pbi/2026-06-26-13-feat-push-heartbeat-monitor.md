# PBI-13: Push型監視（パッシブ heartbeat）

## ユーザーストーリー
**USMユーザーとして**、外部サービス（cronジョブ・バッチ処理等）が一定間隔でUSMに「生存報告」を送り、報告が来なくなったらDOWNとして検知したい、なぜなら **USMがプローブするのではなく、監視対象側が能動的に報告するパターン（Dead Man's Switch）が必要なケースがあるから**

## ビジネス価値
- 外部からHTTPSアクセスできないサービス（社内バッチ、cronジョブ）の監視が可能になる
- Uptime Kumaの「Push」モニタータイプと同等の機能を提供できる

---

## BDD受け入れシナリオ

```gherkin
Scenario: 外部サービスが期待間隔内にPushを送ると UP
  Given "push" タイプのモニターが interval_sec=300 で設定されている
  And   USMがPush受信用のメッセージIDを発行している
  When  外部サービスが chrome.runtime.sendMessage でPushを送る
  Then  heartbeat.status = 1 で記録される

Scenario: Push間隔を超過するとDOWNを記録
  Given "push" タイプのモニターが interval_sec=300 で設定されている
  When  最後のPushから 300秒以上経過する
  Then  heartbeat.status = 0 で記録される
  And   ユーザーにChrome通知が届く

Scenario: Pushトークンを使ったURL形式のPush送信
  Given モニターにPushトークン "abc123" が発行されている
  When  外部サービスが chrome.runtime.sendMessage({ type: 'push', token: 'abc123' }) を送る
  Then  対応するモニターに heartbeat が記録される
```

---

## 受け入れ基準
- [ ] `MonitorType` に `'push'` が追加される
- [ ] `Monitor` に `push_token?: string` フィールドが追加される（UUID自動生成）
- [ ] Push受信は `chrome.runtime.onMessageExternal` または `chrome.runtime.onMessage` で受け付ける
- [ ] Push受信時に `heartbeat.status = 1` を記録する
- [ ] 毎分tickで「最後のPushから interval_sec 超過」を検出し `status = 0` を記録する
- [ ] ダッシュボードにPushトークン（コピー可能）と受信URL例を表示する
- [ ] Push型モニターはUSMが能動的なfetchを行わない

## テスト戦略
### 単体テスト（`tests/unit/push.test.ts`）
- Push受信 → heartbeat status=1 記録
- 超過検知 → heartbeat status=0 記録
- 不正トークン → 無視される

## 技術的考慮事項
- `chrome.runtime.onMessageExternal` を使えば外部Webページからもメッセージ送信可能
- manifest.json に `"externally_connectable"` の設定が必要
- Pushトークンは `crypto.randomUUID()` で生成
- 毎分tickのrunMonitorCycleでpush型はfetchせず「タイムアウト超過チェック」のみ行う

## 実装手順
1. `types.ts`: `'push'` 追加、`push_token` フィールド追加
2. `db/schema.ts`: version up（push_token フィールド追加）
3. `background/index.ts`: `onMessageExternal` でPush受信処理、tick時の超過チェック
4. `AddMonitorModal.vue`: push タイプ追加
5. `ProbeLog.vue` または MonitorCard: トークン表示UI

## Definition of Done
- [ ] 単体テスト全パス
- [ ] 既存テスト全パス
- [ ] Push送信でheartbeatが記録されることをダッシュボードで確認
- [ ] タイムアウト超過でDOWN記録・通知が届くことを確認
