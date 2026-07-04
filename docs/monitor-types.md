---
layout: default
title: 監視タイプ
---

# 監視タイプ一覧

## HTTP / HTTPS

HTTP ステータスコードで死活監視します。200〜399 番台を UP、それ以外を DOWN と判定します。

- **URL**: `https://example.com`
- **用途**: Web サイト・API エンドポイントの監視

## DNS / DoH

Cloudflare DNS over HTTPS 経由で、ドメインの A レコード解決を確認します。

- **URL/ホスト**: `example.com`
- **用途**: ドメインの DNS 健全性確認

## TCP

指定ホスト・ポートへの TCP 接続確認を行います。

- **URL**: `example.com:5432`
- **用途**: データベース・SMTP など TCP サービスの監視

## WebSocket

WebSocket ハンドシェイクの成否を確認します。

- **URL**: `wss://example.com/ws`
- **用途**: リアルタイム通信サービスの監視

## Keyword

レスポンスボディに特定のキーワードが含まれるか（または含まれないか）を確認します。

- **URL**: `https://example.com/health`
- **追加設定**:
  - キーワード
  - キーワードが **含まれない** 場合に DOWN とするオプション
- **用途**: ヘルスチェックエンドポイントの文字列確認

## JSON Query

JSON レスポンスの特定パスの値を検証します。

- **URL**: `https://api.example.com/status`
- **追加設定**:
  - JSON Path（例: `$.status`）
  - 期待値（例: `ok`）
- **用途**: API の詳細な状態確認

## Push（Dead Man's Switch）

外部サービス（cron ジョブ・バッチ処理など）が、一定間隔で USM に生存報告を送信します。送信が止まると DOWN を検知します。

- **トークン**: 自動生成された Push トークンを外部サービスに設定
- **送信例**:
  ```javascript
  chrome.runtime.sendMessage('YOUR_EXTENSION_ID', {
    type: 'push',
    token: 'YOUR_PUSH_TOKEN'
  })
  ```
- **用途**: 社内バッチ・cron ジョブ・バックアップ処理の監視

### Push トークンの取得

1. Push タイプのモニターを作成
2. モーダル内のトークンをコピー
3. 外部サービスの送信コードに貼り付ける
