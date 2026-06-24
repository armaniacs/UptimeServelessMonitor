# PBI: DOWN検知と通知 — ダウンをブラウザ通知で即座に知れる

## ユーザーストーリー
開発者として、監視対象がダウン（または復旧）した時点でChromeデスクトップ通知を受け取りたい、なぜならダッシュボードを常時見ていなくても障害に即座に気づけるから

## ビジネス価値
- 通知があることで「監視している」という安心感が生まれる
- 一時的なネットワーク揺らぎによる誤検知を防ぐ3回リトライがUXの信頼性を高める

## BDD受け入れシナリオ

```gherkin
Scenario: サービスがダウンしたら通知が来る
  Given "APIサーバー" モニターが稼働中（直近ステータス UP）
  When  連続3回の監視チェックがタイムアウトまたは5xx で失敗する
  Then  "APIサーバー がダウンしました" のChrome通知が表示される
  And   heartbeats に status=0 が記録される

Scenario: サービスが復旧したら通知が来る
  Given "APIサーバー" モニターがダウン中（直近ステータス DOWN）
  When  監視チェックが 200 OK を返す
  Then  "APIサーバー が復旧しました" のChrome通知が表示される
  And   heartbeats に status=1 が記録される

Scenario: 1〜2回の失敗では通知が来ない
  Given "APIサーバー" モニターが稼働中
  When  1回だけ監視チェックが失敗し、次の試行で成功する
  Then  Chrome通知は表示されない
  And   heartbeats に status=1 が記録される（最終的な成功結果）

Scenario: ステータスが変化しない場合は通知が来ない
  Given "APIサーバー" モニターが UP 状態
  When  監視チェックが 200 OK を返し続ける
  Then  Chrome通知は表示されない
```

## 受け入れ基準
- [ ] 初回失敗後、5秒後にリトライし、合計3回連続失敗でDOWN確定
- [ ] DOWN確定時のみ `chrome.notifications.create` で通知を送る
- [ ] 直前のステータスと変化がない場合は通知しない（UP→DOWN または DOWN→UP のみ）
- [ ] heartbeats テーブルへの記録は1回のアラームサイクルに1件（最終判定結果）
- [ ] `checkWithRetry` 関数が単体テストで検証済み

## テスト戦略（t_wadaスタイル）

### E2Eテスト（手動）
- 存在しないURLを登録し、1分後にDOWN通知が来ることを確認
- その後URLを正常なものに変更して、復旧通知が来ることを確認

### 単体テスト（Vitest）
- `checkWithRetry(checker, maxAttempts=3, retryDelayMs=5000)`
  - 1回目成功 → checker呼び出し1回、status=1 を返す
  - 1回失敗→2回目成功 → checker呼び出し2回、status=1 を返す
  - 3回連続失敗 → checker呼び出し3回、status=0 を返す
  - リトライ間のsleep が retryDelayMs であること（fake timers で検証）
- `notifyIfChanged(monitor, newStatus, prevStatus)`
  - UP→DOWN: `chrome.notifications.create` が呼ばれる
  - DOWN→UP: `chrome.notifications.create` が呼ばれる
  - UP→UP: 呼ばれない
  - DOWN→DOWN: 呼ばれない

## 実装アプローチ
- **依存PBI**: PBI-01（HTTP監視MVP）の完了後に着手
- **Outside-In**: retry ロジック単体テスト → Service Worker への組み込み

## 見積もり
3 SP

## 技術的考慮事項
- `sleep(ms)` は `setTimeout` のPromiseラップで実装（テストでは `vi.useFakeTimers()` を使用）
- `chrome.notifications` は manifest.json の `permissions` に `"notifications"` が必要（PBI-01で追加済み）
- 直前ステータスの取得: heartbeats テーブルの最新2件を比較する

## 実装者向け注記

### 現状コードの確認
```bash
grep -rn "checkWithRetry\|retryDelay\|notifications" src/ 2>/dev/null
```

### 実装手順
1. `src/background/retry.ts` に `checkWithRetry` を実装（テストファースト）
2. `src/background/index.ts` の `runMonitor` を `checkWithRetry` に切り替え
3. `notifyIfChanged` ヘルパーを `src/background/index.ts` に追加

### 落とし穴
- Vitest でタイマーを使う場合は `vi.useFakeTimers()` + `vi.runAllTimersAsync()` を `beforeEach`/`afterEach` で対にすること
- chrome.notifications の icon は `icons/icon48.png` を参照（manifest.json の web_accessible_resources に含める必要はないが、ファイルが存在しないとエラーになる）

## Definition of Done
- [ ] 全BDDシナリオが手動確認済み
- [ ] `npx vitest run` が全件 PASS
- [ ] 誤検知テスト（1回失敗）で通知が出ないことを確認
- [ ] コードレビュー完了
