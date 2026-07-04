# PBI-15: 通知のカスタマイズ

## ユーザーストーリー
**USMユーザーとして**、DOWN通知の挙動（再通知間隔・回復通知の有無）を設定したい、なぜなら **長期間DOWNが続くと毎分通知が飛んで通知疲れが起きるし、回復したときも知りたいから**

## ビジネス価値
- 長時間DOWNでの通知スパム防止
- 回復通知により「気づかないうちに直っていた」問題を解消
- Uptime Kumaの通知カスタマイズと同等の体験

---

## BDD受け入れシナリオ

```gherkin
Scenario: DOWN継続中の再通知を抑制する
  Given 再通知間隔が "30分" に設定されている
  When  あるモニターが DOWN し続けて毎分tickが走る
  Then  最初のDOWN通知のあと 30分間は再通知しない
  And   30分経過後に再度 DOWN 通知が届く

Scenario: 回復通知を受け取る
  Given "回復時に通知" が ON に設定されている
  When  DOWN だったモニターが UP に回復する
  Then  "モニターが回復しました" という Chrome通知が届く

Scenario: 回復通知を無効化する
  Given "回復時に通知" が OFF に設定されている
  When  DOWN だったモニターが UP に回復する
  Then  回復通知は届かない
```

---

## 受け入れ基準
- [ ] `AppSettings` に以下が追加される
  - `notify_re_alert_minutes: number`（デフォルト: 0 = 毎回通知）
  - `notify_on_recovery: boolean`（デフォルト: true）
- [ ] DOWN継続中の再通知は `chrome.storage.session` の `lastNotifiedAt[monitorId]` で制御する
- [ ] 回復（前回DOWN → 今回UP）を検出したとき、`notify_on_recovery=true` なら回復通知を送る
- [ ] `SettingsPanel.vue` に再通知間隔と回復通知のUI（セレクトボックス・トグル）を追加する
- [ ] 設定はDBの `AppSettings` として保存・ロードされる

## テスト戦略
### 単体テスト（`tests/unit/notification.test.ts`）
- 前回通知から interval 未経過 → 通知しない
- 前回通知から interval 経過 → 通知する
- 前回DOWN → 今回UP かつ notify_on_recovery=true → 回復通知
- 前回DOWN → 今回UP かつ notify_on_recovery=false → 通知なし

## 技術的考慮事項
- `lastNotifiedAt` は `chrome.storage.session`（SW再起動でリセット）に `{ [monitorId]: timestamp }` で保存
- 再通知間隔 0 は「毎回通知」として扱う
- 回復検知は `background/index.ts` の `notifyIfChanged` 関数を拡張して実装

## 実装手順
1. `types.ts`: `AppSettings` に新フィールド追加
2. `tests/unit/notification.test.ts`: テスト先書き
3. `background/index.ts`: `notifyIfChanged` 関数に再通知・回復通知ロジック追加
4. `SettingsPanel.vue`: 設定UIを追加

## Definition of Done
- [ ] 単体テスト全パス
- [ ] 既存テスト全パス
- [ ] 設定パネルから再通知間隔・回復通知を変更できる
- [ ] DOWN継続時の再通知が設定通り抑制される
- [ ] 回復時に通知が届く（ON設定時）
