# USM PBI インデックス

最終更新: 2026-07-03（PBI は各リポジトリに配置）

---

## ステータス凡例

| 記号 | 意味 |
|------|------|
| ✅ | 実装済・コミット済 |
| 🔨 | 実装済・未コミット |
| 📋 | PBI作成済・未着手 |
| 🔬 | スパイク（調査PBI） |
| ❌ | 実現不可・Close |

---

## PBI一覧

| # | ファイル | タイトル | ステータス | 難易度 |
|---|---------|---------|-----------|--------|
| 01 | [feat-http-monitor-mvp](2026-06-24-01-feat-http-monitor-mvp.md) | HTTP監視 MVP（プロジェクト基盤・DB・SW・ダッシュボード） | ✅ | — |
| 02 | [feat-down-detection-notification](2026-06-24-02-feat-down-detection-notification.md) | DOWN検知・Chrome通知・3回リトライ | ✅ | — |
| 03 | [feat-heartbeat-bar](2026-06-24-03-feat-heartbeat-bar.md) | ハートビートバー（90日稼働履歴ブロック） | ✅ | — |
| 04 | [feat-response-time-chart](2026-06-24-04-feat-response-time-chart.md) | レスポンスタイムグラフ（Chart.js折れ線） | ✅ | — |
| 05 | [feat-dns-monitor](2026-06-24-05-feat-dns-monitor.md) | DNS/DoH監視（Cloudflare DoH経由） | ✅ | — |
| 06 | [feat-ush-reporting](2026-06-24-06-feat-ush-reporting.md) | USH連携レポート（SHA-256匿名送信） | ✅ | — |
| 07 | [feat-usp-export](2026-06-24-07-feat-usp-export.md) | USP設定エクスポート（usm-config.json） | ✅ | — |
| 08 | [feat-data-retention](2026-06-24-08-feat-data-retention.md) | データ保持自動管理（90日/100,000件） | ✅ | — |
| 09 | [feat-monitor-stats-summary](2026-06-25-09-feat-monitor-stats-summary.md) | 統計サマリー（Ping/稼働率 24h/30d/90d） | ✅ | — |
| 10 | [feat-keyword-json-monitor](2026-06-26-10-feat-keyword-json-monitor.md) | Keyword / JSON Query / keyword_absent監視 | ✅ | ⭐⭐ |
| 11 | [spike-ssl-cert-expiry](2026-06-26-11-spike-ssl-cert-expiry.md) | SSL証明書有効期限監視（スパイク調査） | ❌ | ⭐⭐⭐ |
| 12 | [feat-tcp-port-monitor](2026-06-26-12-feat-tcp-port-monitor.md) | TCP Port監視 | ✅ | ⭐ |
| 13 | [feat-push-heartbeat-monitor](2026-06-26-13-feat-push-heartbeat-monitor.md) | Push型監視（Dead Man's Switch） | ✅ | ⭐⭐⭐ |
| 14 | [feat-monitor-edit](2026-06-26-14-feat-monitor-edit.md) | モニター編集UI | ✅ | ⭐ |
| 15 | [feat-notification-customize](2026-06-26-15-feat-notification-customize.md) | 通知カスタマイズ（再通知間隔・回復通知） | ✅ | ⭐⭐ |
| 16 | [feat-status-page](2026-06-26-16-feat-status-page.md) | ローカルステータスページ | ✅ | ⭐⭐ |
| 17 | [feat-maintenance-window](2026-06-26-17-feat-maintenance-window.md) | メンテナンス期間設定 | ✅ | ⭐⭐⭐ |
| 18 | [feat-monitor-tags](2026-06-26-18-feat-monitor-tags.md) | タグ・グルーピング | ✅ | ⭐⭐ |
| 19 | [feat-response-time-threshold](2026-06-26-19-feat-response-time-threshold.md) | レスポンスタイム閾値アラート | ✅ | ⭐ |
| 20 | [feat-usp-import](2026-06-26-20-feat-usp-import.md) | USPインポート（設定の一括復元） | ✅ | ⭐⭐ |
| 21 | [feat-badge-display](2026-06-26-21-feat-badge-display.md) | 拡張アイコンバッジ（DOWN件数表示） | ✅ | ⭐ |
| 22 | [feat-websocket-monitor](2026-06-26-22-feat-websocket-monitor.md) | WebSocket監視 | ✅ | ⭐⭐ |
| 23 | [spike-sqlite-wasm](2026-06-27-23-spike-sqlite-wasm.md) | SQLite Wasm 導入スパイク（OPFS / 時系列性能検証） | ✅ | 🔬 |
| 24 | [feat-sqlite-wasm-migration](2026-06-27-24-feat-sqlite-wasm-migration.md) | SQLite Wasm へのDB移行（Dexie + IndexedDB 置き換え） | ✅ | ⭐⭐⭐⭐ |
| 25 | [feat-heartbeat-rollup](2026-06-27-25-feat-heartbeat-rollup.md) | heartbeats の段階的集約（7日生データ→1時間集約90日保持） | ✅ | ⭐⭐⭐ |
| 26 | [feat-extended-retention](2026-06-28-26-feat-extended-retention.md) | heartbeats 拡張保持モード（1日/1週間段階集約・15ヶ月保持） | ✅ | ⭐⭐⭐ |
| 27 | [feat-chart-line-width](2026-07-01-27-feat-chart-line-width.md) | グラフ線太さ設定（1px/3px/5px） | ✅ | ⭐ |
| 28 | [feat-monitor-card-click-edit](2026-07-01-28-feat-monitor-card-click-edit.md) | モニターカード名前クリックで編集 | ✅ | ⭐ |
| 29 | [fix-push-security-hardening](2026-07-02-29-fix-push-security-hardening.md) | Push heartbeat セキュリティ多層防御（レート制限・トークン照合強化） | ✅ | ⭐⭐ |
| 30 | [fix-tcp-rename-http-port](2026-07-02-30-fix-tcp-rename-http-port.md) | TCP モニターを http-port にリネーム（実態に合わせた名称修正） | ✅ | ⭐ |
| 31 | [feat-privacy-policy](2026-07-02-31-feat-privacy-policy.md) | プライバシーポリシー作成（Chrome Web Store 要件対応） | ✅ | ⭐ |
| 32 | [feat-i18n-support](2026-07-02-32-feat-i18n-support.md) | UI文字列の i18n 化 | 🔨 | ⭐⭐⭐ |
| 33 | [fix-form-accessibility-labels](2026-07-02-33-fix-form-accessibility-labels.md) | フォーム入力にラベルを追加（アクセシビリティ対応） | ✅ | ⭐ |
| 34 | [feat-offscreen-recovery](2026-07-02-34-feat-offscreen-recovery.md) | Offscreen Document 回復機構（ping ハートビート + 強制再作成） | 🔨 | ⭐⭐ |
| 35 | [fix-ipv6-http-port-parsing](2026-07-02-35-fix-ipv6-http-port-parsing.md) | HTTP Port モニターの IPv6 アドレス host:port 解析修正 | ✅ | ⭐ |
| 36 | [fix-sqlite-concurrency-serialization](2026-07-02-36-fix-sqlite-concurrency-serialization.md) | SQLite Worker リクエストの直列化 | 🔨 | ⭐⭐ |
| 37 | [fix-initdb-monitoring-cycle-race](2026-07-02-37-fix-initdb-monitoring-cycle-race.md) | initDb() 完了前の監視サイクル実行を防ぐ | 🔨 | ⭐⭐ |
| 38 | [feat-i18n-status-notification](2026-07-03-38-feat-i18n-status-notification.md) | ステータスページと通知文言の i18n 化 | 🔨 | ⭐⭐ |
| 39 | [fix-http-port-url-validation](2026-07-03-39-fix-http-port-url-validation.md) | HTTP-PORT モニターの URL バリデーション強化 | 🔨 | ⭐ |
| 40 | [fix-offscreen-recovery-latency](2026-07-03-40-fix-offscreen-recovery-latency.md) | Offscreen Document 回復レイテンシ改善 | ✅ | ⭐⭐⭐ |
| 41 | [refactor-worker-handle-command-pattern](2026-07-03-41-refactor-worker-handle-command-pattern.md) | worker.ts handle() の Command パターン化 | ✅ | ⭐⭐⭐ |
| 42 | [fix-push-timing-side-channel](2026-07-03-42-fix-push-timing-side-channel.md) | onMessageExternal タイミングサイドチャネル修正 | ✅ | ⭐ |
| 43 | [optimize-ush-batch-post](2026-07-03-43-optimize-ush-batch-post.md) | USH レポートのバッチ POST 化 | ✅ | ⭐⭐ |
| 44 | [optimize-push-token-db-filter](2026-07-03-44-optimize-push-token-db-filter.md) | Push トークン照合の DB 層フィルタリング | ✅ | ⭐ |
| 45 | [fix-remaining-i18n-strings](2026-07-03-45-fix-remaining-i18n-strings.md) | 未翻訳文字列の i18n 対応 | ✅ | ⭐ |

**難易度: ⭐=小（〜半日）、⭐⭐=中（1日）、⭐⭐⭐=大（2日以上 or 不確実性あり）**

---

## 進捗サマリー

- **完了**: 01〜10、12、14〜31、33、35〜45 → **45件 / 45件**
- **実現不可・Close**: 11（SSL証明書） → **1件**
- **未着手**: なし → **0件**
- **テスト数**: 364件 / 44ファイル（2026-07-04時点）

---

## 残タスクの推奨実装順序

### v1.0 リリース条件（すべて完了）

check-0_5_0 レビュー（`plans/2026-07-01-2145-review-check-0_5_0.md`）+ 深掘り調査（`plans/dig-findings.md`）により、未対応 High 指摘 6件を PBI-29〜34 として作成。すべて完了:

1. ~~**PBI-29**: Push セキュリティ多層防御（リリースブロッカー、最優先）~~ ✅ 完了
2. ~~**PBI-30**: TCP → http-port リネーム~~ ✅ 完了
3. ~~**PBI-31**: プライバシーポリシー~~ ✅ 完了
4. ~~**PBI-32**: i18n（chrome.i18n 方式を採用）~~ ✅ 完了
5. ~~**PBI-33**: アクセシビリティ（フォームラベル）~~ ✅ 完了
6. ~~**PBI-34**: Offscreen Document 回復機構~~ ✅ 完了

### PBI-30 実装時のレビューから追加された技術負債（すべて完了）

PBI-30 のコードレビューで判明した既存の技術負債を PBI-35〜37 として追加。すべて対応済み:

- ~~**PBI-35**: HTTP Port モニターの IPv6 アドレス解析修正（小）~~ ✅ 完了
- ~~**PBI-36**: SQLite Worker リクエストの直列化（中）~~ ✅ 完了
- ~~**PBI-37**: initDb() 完了前の監視サイクル実行を防ぐ（中）~~ ✅ 完了

### Checking Team レビュー（22名）から追加された改善タスク

2026-07-03 の Checking Team レビューで判明した High/Medium 指摘を PBI-40〜45 として追加:

**High（アーキテクチャレベル）**:
- ~~**PBI-40**: Offscreen Document 回復レイテンシ改善（⭐⭐⭐）— 共有 Promise 集約、grace period リトライ~~ ✅ 完了
- ~~**PBI-41**: worker.ts handle() の Command パターン化（⭐⭐⭐）— 単一責任原則の適用~~ ✅ 完了

**Medium（最適化・セキュリティ）**:
- **PBI-42**: onMessageExternal タイミングサイドチャネル修正（⭐）— 応答タイミングの均一化
- **PBI-43**: USH レポートのバッチ POST 化（⭐⭐）— コスト97%削減
- **PBI-44**: Push トークン照合の DB 層フィルタリング（⭐）— 全モニター走査の排除
- **PBI-45**: 未翻訳文字列の i18n 対応（⭐）— ProbeLog/ResponseTimeChart/HeartbeatBar/App.vue

### 推奨実装順序

1. ~~**PBI-45**: 未翻訳文字列の i18n 対応（小、即完了）~~ ✅ 完了
2. ~~**PBI-42**: タイミングサイドチャネル修正（小、セキュリティ強化）~~ ✅ 完了
3. ~~**PBI-44**: Push トークン DB フィルタリング（小、パフォーマンス改善）~~ ✅ 完了
4. ~~**PBI-43**: USH バッチ POST 化（中、コスト最適化）~~ ✅ 完了
5. ~~**PBI-40**: Offscreen 回復レイテンシ改善（大、アーキテクチャ改善）~~ ✅ 完了
6. ~~**PBI-41**: worker.ts Command パターン化（大、保守性向上）~~ ✅ 完了

---

## アーキテクチャ早見表

```
src/
├── background/
│   ├── index.ts          # SW起動・alarm・message・runMonitoringCycle
│   ├── monitor.ts        # checkHttp / checkDns / checkHttpPort / checkKeyword / checkJsonQuery / checkWebSocket
│   ├── retry.ts          # checkWithRetry（3回リトライ）
│   ├── reporter.ts       # USHへの匿名レポート送信
│   ├── badge.ts          # updateBadge（DOWN件数をアイコンに反映）
│   ├── notification.ts   # isRecovery / shouldNotify（通知制御ロジック）
│   ├── maintenance.ts    # isInMaintenance（メンテナンス期間判定）
│   └── push.ts           # handlePushHeartbeat / checkPushTimeout（Push型監視）
├── db/
│   ├── interface.ts       # DbInterface 型定義
│   ├── schema.ts          # UsmDatabase (Dexie) — 移行読み込みのみ
│   ├── migration.ts       # Dexie → SQLite ワンタイム移行
│   ├── sqlite-client.ts   # SW→Offscreen SQLite クライアント
│   └── cleanup.ts         # pruneHeartbeats（SQL版、worker.ts 内に実装）
├── offscreen/
│   ├── index.html         # Offscreen Document HTML
│   ├── main.ts            # Offscreen エントリポイント（SW↔Worker 中継）
│   ├── worker.ts          # Dedicated Worker（SQLite + OPFS 操作）
│   └── protocol.ts        # SW↔Offscreen メッセージスキーマ
├── shared/
│   ├── types.ts          # Monitor / Heartbeat / AppSettings 型定義
│   ├── hash.ts           # SHA-256 URL ハッシュ（USH用）
│   ├── export.ts         # buildExportJson（USP）
│   ├── import.ts         # parseImportJson（USPインポート）
│   ├── status-logic.ts   # 全体ステータス計算（ステータスページ用）
│   └── tag-filter.ts     # filterByTag / collectAllTags（PBI-18）
├── dashboard/
│   ├── App.vue
│   ├── stats-logic.ts    # computeStats（純粋関数）
│   ├── heartbeat-bar-logic.ts
│   ├── response-chart-logic.ts
│   └── components/
│       ├── MonitorList.vue       # 2カラム全体レイアウト
│       ├── MonitorCard.vue       # 1件カード（HeartbeatBar + Chart）+ 編集ボタン
│       ├── ProbeLog.vue          # 右パネル（StatsSummary + タブ切替）
│       ├── StatsSummary.vue      # 統計5カード
│       ├── AddMonitorModal.vue   # モニター追加・編集共用モーダル
│       ├── HeartbeatBar.vue
│       ├── ResponseTimeChart.vue
│       └── SettingsPanel.vue     # DoH・通知・USH・エクスポート・インポート
└── status/
    └── App.vue             # ローカルステータスページ（PBI-16）
```

---

## 実装済みモニタータイプ

| タイプ | 説明 | 実装 |
|--------|------|------|
| `http` | HTTPステータスコードで死活監視 | ✅ PBI-01 |
| `dns` | DoH経由でDNSレコード解決確認 | ✅ PBI-05 |
| `keyword` | レスポンスボディのキーワード有無 | ✅ PBI-10 |
| `json_query` | JSONレスポンスのパス値を検証 | ✅ PBI-10 |
| `tcp` | TCPポートへの接続確認 | ✅ PBI-12 |
| `websocket` | WebSocketハンドシェイク確認 | ✅ PBI-22 |
| `push` | 外部サービスからのPush（Dead Man's Switch） | ✅ PBI-13 |

---

## DB スキーマ履歴

### Dexie (IndexedDB) — 移行読み込みのみ

| version | 変更内容 |
|---------|---------|
| 1 | `monitors` / `heartbeats` 初期スキーマ |
| 2 | `monitors` に optional `tags` フィールドを追加（PBI-18） |
| 3 | `maintenances` テーブルを追加（PBI-17） |

### SQLite (OPFS) — メインストレージ

| テーブル | 用途 |
|----------|------|
| `monitors` | モニター設定 |
| `heartbeats` | 直近7日の生ハートビート |
| `heartbeats_hourly` | 7〜90日の1時間集約（PBI-25） |
| `heartbeats_daily` | 90日〜15ヶ月の1日集約（PBI-26） |
| `heartbeats_weekly` | 15ヶ月超の1週間集約（PBI-26） |
| `maintenances` | メンテナンス期間 |

> **注意**: PBI-10〜22で追加した `keyword` / `max_response_ms` 等のフィールドは optional のため DB version up 不要（Dexie はインデックス定義のみ管理）。

---

## テスト環境

- **テストフレームワーク**: Vitest v3
- **DBモック**: `@subframe7536/sqlite-wasm` + `useMemoryStorage`（in-memory SQLite）/ `fake-indexeddb`（移行テスト）
- **fetchモック**: `vi.stubGlobal('fetch', ...)` をテスト内で使用
- **現在のテスト数**: 339件（42ファイル）
- **実行コマンド**: `npm test`

---

## Chrome拡張 MV3 制約メモ

| 制約 | 内容 |
|------|------|
| アラーム最小間隔 | `chrome.alarms` は 1分が最小。それ以下の頻度は不可 |
| `fetch` のCORS | opaque responseではボディが読めない（keyword/JSON Query に影響） |
| ICMP ping | Service Workerから直接は不可。fetchで代替 |
| `webRequest` ブロッキング | MV3では廃止。観察のみ可能 |
| `webRequest.getSecurityInfo` | MV3での利用可否は要スパイク確認（PBI-11） |
| SW ライフサイクル | Service Workerは非アクティブ時にアンロードされる。`chrome.alarms` が再起動させる |
| IndexedDB | SW・ダッシュボードページ・ステータスページ間で同一DBを共有できる |
| Offscreen Document | Chrome 109+。SW→Offscreen→Worker で OPFS にアクセス |
| OPFS | Dedicated Worker 内の `createSyncAccessHandle` でのみ書き込み可能 |

---

## よく使うコマンド

```bash
make build       # Chrome拡張をビルド（dist/）
make dev         # ウォッチモードでビルド
make test        # テストを1回実行
make test-watch  # テストをウォッチモードで実行
make clean       # dist/ を削除
```
