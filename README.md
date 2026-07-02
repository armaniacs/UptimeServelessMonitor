# Uptime Serverless Monitor (USM)

Chrome 拡張機能として動作する、ブラウザベースの死活監視ツール。外部サーバー不要で HTTP / DNS / TCP / WebSocket / Keyword / JSON Query / Push 型の監視が行えます。

USM は **Uptime Serverless** シリーズのクライアントです。サーバー側集計 Hub（USH）やシングルバイナリ Probe（USP）と組み合わせることもできます。

## 機能 / Features

- **7 種類の監視タイプ** / 7 Monitor Types
  - HTTP / HTTPS ステータスコード監視
  - DNS / DoH 解決監視
  - HTTP ポート接続監視（旧 TCP ポート）
  - WebSocket ハンドシェイク監視
  - キーワード有無監視 (Keyword)
  - JSON Query 監視
  - Push 型監視 / Dead Man's Switch
- **DOWN 検知と通知** / DOWN Detection & Alerts — 3 回のリトライ後に Chrome 通知、復旧時も通知
- **再通知間隔設定** / Configurable Re-alert Intervals
- **メンテナンス期間** / Maintenance Windows — 繰り返し / 一回限りの両対応
- **タグとグループ化** / Tags & Grouping
- **しきい値アラート** / Response Time Threshold Alerts
- **ハートビートバー** / Heartbeat Bar — 90 日間の稼働履歴を可視化
- **レスポンスタイムグラフ** / Response Time Chart (Chart.js)
- **統計サマリー** / Statistics Summary — 現在の Ping、平均 24h、稼働率 24h / 30d / 90d
- **バッジ表示** / Badge Display — 拡張アイコンに DOWN 件数を表示
- **USH 連携** / USH Reporting — SHA-256 匿名レポート送信
- **USP 設定エクスポート / インポート** / USP Import/Export (JSON config)
- **データ保持自動管理** / Data Retention — 90 日 (Compact) / 15 ヶ月 (Extended)

## インストール / Installation

### Chrome Web Store（準備中）

準備ができ次第公開予定です。

### パッケージ化されていない拡張機能から読み込む

```sh
git clone https://github.com/yaar/UptimeServelessMonitor.git
cd UptimeServelessMonitor
npm install
npm run build
```

1. Chrome で `chrome://extensions/` を開く
2. 右上の **デベロッパーモード** を ON
3. **「パッケージ化されていない拡張機能を読み込む」** をクリック
4. `dist/` フォルダを選択

## クイックスタート / Quick Start

1. 拡張アイコンをクリックしてダッシュボードを開く
2. **+ 監視を追加** から監視タイプ・URL・間隔を設定
3. 保存後、1 分で監視が自動開始

## 技術スタック / Tech Stack

| カテゴリ | 使用技術 |
|----------|----------|
| 言語 | TypeScript |
| UI | Vue 3 + Tailwind CSS v4 |
| データベース | SQLite (OPFS via `@subframe7536/sqlite-wasm`) |
| グラフ描画 | Chart.js + date-fns |
| ビルド | Vite 6 + `@crxjs/vite-plugin` |
| テスト | Vitest (295 tests, 37 files) |
| 拡張形式 | Chrome Manifest V3 |
| 最低 Chrome バージョン | 109 (Offscreen Document API) |

## ファイル構成 / File Structure

```
src/
├── background/        # Service Worker — 監視エンジン本体
├── offscreen/         # Offscreen Document + Dedicated Worker — SQLite Wasm 実行
├── db/                # SQLite クライアント、マイグレーション、インターフェース
├── shared/            # 型定義、設定、ハッシュ、エクスポート/インポート、ユーティリティ
├── dashboard/         # ダッシュボード SPA (Vue 3)
└── status/            # 公開ステータスページ SPA (Vue 3)
```

## 開発コマンド / Commands

```sh
npm run build       # 本番ビルド → dist/
npm run dev         # ウォッチモードビルド
npm test            # テスト実行 (Vitest)
npm run test:watch  # ウォッチモードテスト
```

## 関連リポジトリ / Related Repositories

- [UptimeServelessHub](https://github.com/yaar/UptimeServelessHub) — USM / USP からのレポートを集計する Hub サーバー
- [UptimeServelessProbe](https://github.com/yaar/UptimeServelessProbe) — Go 製シングルバイナリ Probe daemon

## プライバシーポリシー / Privacy Policy

USM が収集・保存・送信するデータの詳細については [PRIVACY.md](./PRIVACY.md) を参照してください。

## ライセンス / License

Private
