# Uptime Serverless Monitor (USM)

Chrome 拡張で動作する、ブラウザベースの Web サービス死活監視ツールです。外部サーバーやアカウント登録不要で、PC のブラウザから直接 HTTP / DNS / TCP / WebSocket / Keyword / JSON Query / Push 型の監視が行えます。

USM は **Uptime Serverless** シリーズのクライアントです。サーバー側の集計 Hub（USH）やシングルバイナリ Probe（USP）と組み合わせることもできます。

[![GitHub Pages](https://img.shields.io/badge/docs-GitHub%20Pages-blue)](https://yaar.github.io/UptimeServelessMonitor/)

## 関連リポジトリ

- [UptimeServelessHub](https://github.com/yaar/UptimeServelessHub) - USM / USP からのレポートを集計する Hub サーバー
- [UptimeServelessProbe](https://github.com/yaar/UptimeServelessProbe) - Go 製のシングルバイナリ Probe daemon

## 主な機能

- **7 種類の監視タイプ**
  - HTTP / HTTPS ステータスコード監視
  - DNS / DoH 解決監視
  - TCP ポート接続監視
  - WebSocket ハンドシェイク監視
  - キーワード有無監視
  - JSON Query 監視
  - Push 型監視（Dead Man's Switch）
- **90 日間の稼働履歴**をハートビートバーで可視化
- **レスポンスタイムグラフ**（Chart.js 折れ線グラフ）
- **統計サマリー**（24h / 30d / 90d の Ping / 稼働率）
- **Chrome 通知**（DOWN 検知・回復通知・再通知間隔設定）
- **タグ・グルーピング**によるフィルタリング
- **メンテナンス期間**設定（通知抑制）
- **ローカルステータスページ**（閲覧専用）
- **USH 連携**（SHA-256 匿名レポート送信）
- **USP 設定エクスポート / インポート**
- **データ保持自動管理**（90 日 / 100,000 件）

## インストール

### Chrome Web Store から（準備中）

現在、Chrome Web Store 公開を準備中です。

### パッケージ化されていない拡張機能からインストール

1. このリポジトリをクローンまたは ZIP ダウンロード
2. `npm install && make build` でビルド
3. Chrome で `chrome://extensions/` を開く
4. 右上の **デベロッパーモード** を ON
5. **「パッケージ化されていない拡張機能を読み込む」** をクリック
6. ビルドされた `dist/` フォルダを選択

詳細は [インストールガイド](https://yaar.github.io/UptimeServelessMonitor/installation) を参照してください。

## クイックスタート

1. 拡張アイコンをクリックしてダッシュボードを開く
2. **「+ 監視を追加」** をクリック
3. 監視タイプ・URL・間隔を設定して保存
4. 1 分後から自動で監視が開始されます

## ドキュメント

- [インストールガイド](https://yaar.github.io/UptimeServelessMonitor/installation)
- [使い方](https://yaar.github.io/UptimeServelessMonitor/usage)
- [監視タイプ一覧](https://yaar.github.io/UptimeServelessMonitor/monitor-types)
- [よくある質問](https://yaar.github.io/UptimeServelessMonitor/faq)
- [開発者向けガイド](https://yaar.github.io/UptimeServelessMonitor/development)

## 技術スタック

- TypeScript
- Vue 3 + Tailwind CSS v4
- Chrome Manifest V3
- Dexie.js (IndexedDB)
- Chart.js
- Vitest

## 開発

```bash
make dev      # ウォッチモードでビルド
make test     # テスト実行
make build    # 本番ビルド
make clean    # dist/ を削除
```

## ライセンス

MIT
