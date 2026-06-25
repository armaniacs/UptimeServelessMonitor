# USM PBI インデックス

最終更新: 2026-06-26

---

## ステータス凡例

| 記号 | 意味 |
|------|------|
| ✅ | 実装済・コミット済 |
| 🔨 | 実装済・未コミット |
| 📋 | PBI作成済・未着手 |
| 🔬 | スパイク（調査PBI） |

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
| 09 | [feat-monitor-stats-summary](2026-06-25-09-feat-monitor-stats-summary.md) | 統計サマリー（Ping/稼働率 24h/30d/90d） | 🔨 | — |
| 10 | [feat-keyword-json-monitor](2026-06-26-10-feat-keyword-json-monitor.md) | Keyword / JSON Query / keyword_absent監視 | 📋 | ⭐⭐ |
| 11 | [spike-ssl-cert-expiry](2026-06-26-11-spike-ssl-cert-expiry.md) | SSL証明書有効期限監視（スパイク調査） | 🔬 | ⭐⭐⭐ |
| 12 | [feat-tcp-port-monitor](2026-06-26-12-feat-tcp-port-monitor.md) | TCP Port監視 | 📋 | ⭐ |
| 13 | [feat-push-heartbeat-monitor](2026-06-26-13-feat-push-heartbeat-monitor.md) | Push型監視（Dead Man's Switch） | 📋 | ⭐⭐⭐ |
| 14 | [feat-monitor-edit](2026-06-26-14-feat-monitor-edit.md) | モニター編集UI | 📋 | ⭐ |
| 15 | [feat-notification-customize](2026-06-26-15-feat-notification-customize.md) | 通知カスタマイズ（再通知間隔・回復通知） | 📋 | ⭐⭐ |
| 16 | [feat-status-page](2026-06-26-16-feat-status-page.md) | ローカルステータスページ | 📋 | ⭐⭐ |
| 17 | [feat-maintenance-window](2026-06-26-17-feat-maintenance-window.md) | メンテナンス期間設定 | 📋 | ⭐⭐⭐ |
| 18 | [feat-monitor-tags](2026-06-26-18-feat-monitor-tags.md) | タグ・グルーピング | 📋 | ⭐⭐ |
| 19 | [feat-response-time-threshold](2026-06-26-19-feat-response-time-threshold.md) | レスポンスタイム閾値アラート | 📋 | ⭐ |
| 20 | [feat-usp-import](2026-06-26-20-feat-usp-import.md) | USPインポート（設定の一括復元） | 📋 | ⭐⭐ |
| 21 | [feat-badge-display](2026-06-26-21-feat-badge-display.md) | 拡張アイコンバッジ（DOWN件数表示） | 📋 | ⭐ |
| 22 | [feat-websocket-monitor](2026-06-26-22-feat-websocket-monitor.md) | WebSocket監視 | 📋 | ⭐⭐ |

**難易度: ⭐=小（〜半日）、⭐⭐=中（1日）、⭐⭐⭐=大（2日以上 or 不確実性あり）**

---

## 推奨実装順序

### 今すぐ着手（価値大・工数小）
1. **PBI-09** コミット（実装済のため `git commit` するだけ）
2. **PBI-14** モニター編集UI（`updateMonitor` はDB側実装済、UIのみ追加）
3. **PBI-21** バッジ表示（`chrome.action.setBadgeText` 数行で完結）
4. **PBI-19** レスポンスタイム閾値（`runMonitor` に数行追加するだけ）
5. **PBI-12** TCP監視（`checkTcp` を monitor.ts に追加するだけ）

### 次に着手（機能価値が高い）
6. **PBI-10** Keyword / JSON Query（新モニタータイプ群、TDD実装）
7. **PBI-20** USPインポート（PBI-07エクスポートの対、セットで価値が出る）
8. **PBI-15** 通知カスタマイズ（再通知間隔・回復通知）
9. **PBI-22** WebSocket監視（新モニタータイプ）

### まとまった時間が必要
10. **PBI-16** ステータスページ（新HTMLページ＋Vite設定変更）
11. **PBI-18** タグ・グルーピング（DB変更＋UIが複数箇所）
12. **PBI-17** メンテナンス期間（DB新テーブル＋時刻ロジック）
13. **PBI-13** Push型監視（`onMessageExternal` + manifest変更）

### スパイク先行が必要
14. **PBI-11** SSL証明書（MV3 で `webRequest.getSecurityInfo` が使えるか調査が必要）

---

## アーキテクチャ早見表

```
src/
├── background/
│   ├── index.ts          # SW起動・alarm・message・runMonitoringCycle
│   ├── monitor.ts        # checkHttp / checkDns / (今後: checkKeyword等)
│   ├── retry.ts          # checkWithRetry（3回リトライ）
│   └── reporter.ts       # USHへの匿名レポート送信
├── db/
│   ├── schema.ts         # UsmDatabase (Dexie) — version管理はここ
│   └── cleanup.ts        # pruneHeartbeats（90日/10万件）
├── shared/
│   ├── types.ts          # Monitor / Heartbeat / AppSettings 型定義
│   ├── hash.ts           # SHA-256 URL ハッシュ（USH用）
│   └── export.ts         # buildExportJson（USP）
└── dashboard/
    ├── App.vue
    ├── stats-logic.ts    # computeStats（純粋関数）
    ├── heartbeat-bar-logic.ts
    ├── response-chart-logic.ts
    └── components/
        ├── MonitorList.vue       # 2カラム全体レイアウト
        ├── MonitorCard.vue       # 1件カード（HeartbeatBar + Chart）
        ├── ProbeLog.vue          # 右パネル（StatsSummary + タブ）
        ├── StatsSummary.vue      # 統計5カード
        ├── AddMonitorModal.vue   # モニター追加モーダル
        ├── HeartbeatBar.vue
        ├── ResponseTimeChart.vue
        └── SettingsPanel.vue
```

---

## DB スキーマ履歴

| version | 変更内容 |
|---------|---------|
| 1 | `monitors` / `heartbeats` 初期スキーマ |
| 2 | PBI-10: `keyword` / `keyword_absent` / `json_path` / `expected_value` フィールド追加（予定） |
| 3 | PBI-12/13/19: `tcp` / `push_token` / `max_response_ms` フィールド追加（予定） |
| 4 | PBI-17: `maintenances` テーブル追加（予定） |
| 5 | PBI-18: `tags` フィールド追加（予定） |

> **注意**: Dexie の `version()` は必ず単調増加させること。既存バージョンは変更しない。

---

## テスト環境

- **テストフレームワーク**: Vitest v3
- **DBモック**: `fake-indexeddb/auto`（`tests/setup.ts` で自動適用）
- **fetchモック**: `vi.stubGlobal('fetch', ...)` をテスト内で使用
- **現在のテスト数**: 52件（10ファイル）全パス
- **実行コマンド**: `npx vitest run`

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

---

## よく使うコマンド

```bash
# テスト実行
npx vitest run

# ビルド
npx vite build

# 特定テストファイルのみ
npx vitest run tests/unit/monitor.test.ts
```
