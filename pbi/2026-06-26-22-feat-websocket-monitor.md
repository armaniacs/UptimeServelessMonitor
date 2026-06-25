# PBI-22: WebSocket監視

## ユーザーストーリー
**USMユーザーとして**、WebSocketエンドポイントへの接続が成功するか監視したい、なぜなら **WebSocketを使ったリアルタイムサービスのエンドポイント死活を確認したいから**

## ビジネス価値
- WebSocketサービスの接続可否をHTTP監視とは独立して確認できる
- Uptime Kumaの「WebSocket Upgrade」と同等の機能

---

## BDD受け入れシナリオ

```gherkin
Scenario: WebSocket接続が成功するとき UP
  Given "websocket" タイプのモニターが url="wss://echo.websocket.org" で設定されている
  When  WebSocket接続のハンドシェイクが成功する
  Then  heartbeat.status = 1 で記録される
  And   ping_ms に接続確立までの時間が記録される

Scenario: WebSocket接続が失敗するとき DOWN
  Given "websocket" タイプのモニターが存在しないエンドポイントを指定している
  When  接続が拒否またはタイムアウトする
  Then  heartbeat.status = 0 で記録される

Scenario: 接続後すぐに切断する（チェックのみ）
  When  WebSocket接続が確立する
  Then  確認後すぐに ws.close() を呼んで切断する
```

---

## 受け入れ基準
- [ ] `MonitorType` に `'websocket'` が追加される
- [ ] `checkWebSocket(url, timeoutMs)` が `src/background/monitor.ts` に実装される
- [ ] 接続成功（`onopen`）→ status=1、即座に `ws.close()` する
- [ ] 接続失敗（`onerror` / タイムアウト）→ status=0
- [ ] `background/index.ts` の type 分岐に `'websocket'` が追加される
- [ ] `AddMonitorModal.vue` に websocket タイプが追加される（プレースホルダー: `wss://example.com/ws`）

## テスト戦略
### 単体テスト（`tests/unit/websocket.test.ts`）
- WebSocket コンストラクタをモックして `onopen` を即座に呼ぶ → status=1
- `onerror` を即座に呼ぶ → status=0
- タイムアウト → status=0

## 技術的考慮事項
- Service Worker内で `new WebSocket(url)` は使用可能（Chrome MV3 SW対応済み）
- `Promise` でラップし `onopen` / `onerror` / `setTimeout` で resolve/reject
- テスト時は `vi.stubGlobal('WebSocket', MockWebSocket)` でモック

## 実装手順
1. `types.ts`: `'websocket'` 追加
2. `tests/unit/websocket.test.ts`: 先書き（WebSocketモック使用）
3. `monitor.ts`: `checkWebSocket()` 実装
4. `background/index.ts`: 分岐追加
5. `AddMonitorModal.vue`: UIに追加

## Definition of Done
- [ ] 単体テスト全パス
- [ ] 既存テスト全パス
- [ ] wss:// エンドポイントに対して UP が記録されることを手動確認
