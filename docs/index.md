---
layout: default
title: ホーム
---

# Uptime Serverless Monitor (USM)

Chrome 拡張で動作する、ブラウザベースの Web サービス死活監視ツールです。

## コンセプト

- **外部サーバー不要**: 監視エンジンはブラウザの Service Worker が担当
- **アカウント不要**: インストールしてすぐに使えます
- **プライバシー重視**: 監視対象 URL はローカルの IndexedDB に保存されます
- **軽量**: 1 分ごとの定期実行で、常時起動不要

## できること

| 機能 | 説明 |
|------|------|
| HTTP/HTTPS 監視 | ステータスコードで死活確認 |
| DNS/DoH 監視 | DNS レコード解決確認 |
| TCP ポート監視 | ポート接続確認 |
| WebSocket 監視 | ハンドシェイク確認 |
| キーワード監視 | レスポンスボディのキーワード有無 |
| JSON Query 監視 | JSON レスポンスのパス値検証 |
| Push 型監視 | 外部サービスからの生存報告（Dead Man's Switch） |
| タグ・グルーピング | タグでモニターを整理・フィルタリング |
| メンテナンス期間 | 通知を一時的に抑制 |
| ローカルステータスページ | 閲覧専用の公開用ページ |
| USH 連携 | 匿名レポート送信（オプション） |

## 関連プロジェクト

Uptime Serverless は以下の 3 つのリポジトリで構成されています。

| リポジトリ | 役割 | 技術 |
|------------|------|------|
| [UptimeServelessMonitor](https://github.com/yaar/UptimeServelessMonitor) | Chrome 拡張監視クライアント | TypeScript / Vue 3 |
| [UptimeServelessHub](https://github.com/yaar/UptimeServelessHub) | レポート集計 Hub サーバー | Go |
| [UptimeServelessProbe](https://github.com/yaar/UptimeServelessProbe) | シングルバイナリ Probe daemon | Go |

## クイックリンク

- [インストール方法](./installation)
- [使い方](./usage)
- [監視タイプの詳細](./monitor-types)
- [よくある質問](./faq)
- [開発者向け情報](./development)
