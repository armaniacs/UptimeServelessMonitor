# PBI-12: TCP Port監視

## ユーザーストーリー
**USMユーザーとして**、指定したホスト:ポートへのTCP接続が成功するか監視したい、なぜなら **HTTPSを提供していないサービス（データベースポート、カスタムTCPサービス等）の死活をURLなしで確認できるから**

## ビジネス価値
- HTTP監視では到達できない非HTTPサービスのポート開閉を確認できる
- Uptime Kumaの「TCP Port」と同等の監視手段になる

---

## BDD受け入れシナリオ

```gherkin
Scenario: TCPポートが開いているとき UP
  Given "tcp" タイプのモニターが url="example.com:5432" で設定されている
  When  example.com の 5432 番ポートが開いている
  Then  heartbeat.status = 1 で記録される
  And   message に "port open" が含まれる

Scenario: TCPポートが閉じているとき DOWN
  Given "tcp" タイプのモニターが url="example.com:9999" で設定されている
  When  9999 番ポートが閉じているまたはホストに到達できない
  Then  heartbeat.status = 0 で記録される
  And   message に接続拒否またはタイムアウトの旨が含まれる

Scenario: 不正な形式のアドレスを指定したとき DOWN
  Given url="not-a-valid-host:" で設定されている
  When  監視が実行される
  Then  heartbeat.status = 0 で記録される
  And   message に "invalid address" が含まれる
```

---

## 受け入れ基準
- [ ] `MonitorType` に `'tcp'` が追加される
- [ ] `checkTcp(host, port, timeoutMs)` が `src/background/monitor.ts` に実装される
- [ ] TCP接続確認は `fetch('http://host:port', { method: 'HEAD' })` を使い接続成否のみ判定する（レスポンスコードは問わない）
- [ ] `Monitor.url` フィールドに `"host:port"` 形式で保存する
- [ ] `background/index.ts` の type 分岐に `'tcp'` が追加される
- [ ] `AddMonitorModal.vue` でタイプ選択に tcp が追加される（プレースホルダー: `example.com:5432`）
- [ ] 既存テストが引き続きパスする

## テスト戦略
### 単体テスト（`tests/unit/tcp.test.ts`）
- fetch成功（任意ステータス）→ status=1
- fetch失敗（接続拒否/タイムアウト）→ status=0
- 不正アドレス → status=0, message="invalid address"

## 技術的考慮事項
- Chrome拡張のSWからはICMPは打てないが`fetch`でTCP層の到達確認は可能
- `fetch` は HTTP レスポンスが返ってくれば（4xx/5xx含む）TCP接続成功とみなす
- 接続拒否の場合は `TypeError: Failed to fetch` が throw される
- `url` の形式を `host:port` でパースし、`http://host:port` に変換してfetch

## 実装手順
1. `types.ts`: `MonitorType` に `'tcp'` 追加
2. `tests/unit/tcp.test.ts`: テスト先書き（Red）
3. `monitor.ts`: `checkTcp(host, port, timeoutMs)` 実装（Green）
4. `background/index.ts`: 分岐追加
5. `AddMonitorModal.vue`: UIに tcp タイプ追加

## Definition of Done
- [ ] 単体テスト全パス
- [ ] 既存テスト全パス
- [ ] ダッシュボードから tcp モニター追加・動作確認
