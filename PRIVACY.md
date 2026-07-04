# Uptime Serverless Monitor（USM）プライバシーポリシー

**最終更新日**: 2026-07-02

本ポリシーは、Chrome 拡張機能 **Uptime Serverless Monitor（以下「USM」）** が収集・保存・送信するデータについて説明するものです。

---

## 1. 収集するデータ

USM は監視対象の死活状態を確認するために、以下のデータを **ユーザーのブラウザ内** で保存します。

| データ項目 | 内容 | 保存場所 | 外部送信 |
|---|---|---|---|
| 監視対象 URL | ユーザーが登録した HTTP/HTTPS/DNS/ポート/WebSocket 等の URL | OPFS 内 SQLite (`usm.sqlite`) | 生 URL は送信しません（※1） |
| 監視タイプ | `http` / `dns` / `http-port` / `keyword` / `json_query` / `websocket` / `push` | OPFS 内 SQLite | USH 連携時のみ（※2） |
| ステータス | 各監視サイクルの UP (`1`) / DOWN (`0`) 結果 | OPFS 内 SQLite | USH 連携時のみ |
| 応答時間（ping_ms） | 監視対象からの応答に要した時間（ミリ秒） | OPFS 内 SQLite | USH 連携時のみ |
| エラーメッセージ | ダウン時の簡潔な理由（例: `timeout`, `HTTP 500`） | OPFS 内 SQLite | USH 連携時のみ |
| タグ | ユーザーが付与したモニター分類用タグ | OPFS 内 SQLite | 送信しません |
| メンテナンス設定 | タイトル、対象モニター、期間、繰り返し設定 | OPFS 内 SQLite | 送信しません |
| USH API キー | Uptime Serverless Hub 連携用の認証トークン | `chrome.storage.local` | 認証ヘッダーとして USH へ送信（※2） |
| USH エンドポイント | レポート送信先 URL | `chrome.storage.local` | 送信先として使用 |
| DoH プロバイダー | DNS over HTTPS 解決に使用する URL | `chrome.storage.local` | 直接使用（送信先として機能） |
| 通知設定 | 復旧通知の ON/OFF、再通知間隔、保持モード | `chrome.storage.local` | 送信しません |
| チャート線太さ | ダッシュボードグラフの表示設定 | `chrome.storage.local` | 送信しません |
| `push_token` | Push 型監視の受信トークン（UUID v4） | OPFS 内 SQLite | 外部ページから受信する際に照合（※3） |
| レート制限状態 | Push トークンごとのリクエスト履歴タイムスタンプ | `chrome.storage.session` | 送信しません |
| 最終実行時刻 | 監視サイクルの最終実行タイムスタンプ | `chrome.storage.session` | 送信しません |
| 最終通知時刻 | モニターごとの最終通知タイムスタンプ | `chrome.storage.session` | 送信しません |
| 移行完了フラグ | データ移行（例: `tcp` → `http-port`）の済みフラグ | `chrome.storage.local` | 送信しません |

※1 **URL の取り扱い**: USH 連携時、送信前にユーザーが選択した `hash_mode`（`path` / `fqdn` / `domain`）に基づいて URL を正規化し、**SHA-256 でハッシュ化** した値のみを送信します。生の URL は Uptime Serverless Hub には送信されません。

※2 **USH 連携はオプション**: USH へのレポート送信は、ユーザーが USM 設定画面でエンドポイントと API キーを入力し有効化した場合にのみ行われます。無効時は一切の外部送信は発生しません。

※3 **Push 型監視**: Push 型監視を使用する場合、外部ページから `chrome.runtime.sendMessage` で拡張機能へハートビートを送信できます。これには `manifest.json` の `externally_connectable: { "matches": ["<all_urls>"] }` が必要です。送受信されるのは `push_token` のみで、トークン照合は拡張機能内で完結します。

---

## 2. 保存場所の詳細

### OPFS 内 SQLite (`usm.sqlite`)

- Origin Private File System（OPFS）に保存される SQLite データベースです。
- 保存内容: `monitors` / `heartbeats` / `heartbeats_hourly` / `maintenances` テーブル。
- ブラウザのプロファイル内に残り、**Google や開発者が直接アクセスすることはありません**。

### `chrome.storage.local`

- 拡張機能の設定（`AppSettings`）と移行フラグを保存します。
- ブラウザセッションが終了しても維持されます。

### `chrome.storage.session`

- レート制限状態、最終実行時刻、最終通知時刻などの一時的な実行状態を保存します。
- ブラウザセッション終了時に消去されます。

---

## 3. 外部送信

### 監視プローブ自体

HTTP / DNS / ポート / WebSocket / Keyword / JSON Query 監視は、ユーザーが登録した対象 URL に対して **ブラウザから直接** リクエストを送信します。これは監視機能の本質であり、対象サーバーに通常のアクセスログと同様の情報が残る場合があります。

### USH（Uptime Serverless Hub）レポート

ユーザーが USH 連携を設定している場合、監視サイクル終了後に以下の JSON を送信します。

```json
{
  "schema": "1",
  "probe_type": "usm",
  "timestamp": 1234567890,
  "monitors": [
    {
      "url_hash": "sha256_hash_of_url",
      "hash_mode": "domain",
      "monitor_type": "http",
      "status": 1,
      "ping_ms": 120,
      "message": ""
    }
  ]
}
```

- `url_hash` は **SHA-256 ハッシュ値** のみです。生 URL は含まれません。
- 認証には `Authorization: Bearer <USH API キー>` ヘッダーを使用します。
- USH 連携が無効な場合、この送信は発生しません。

---

## 4. データの削除

### 拡張機能のアンインストール

USM を Chrome から削除すると、以下が削除されます。

- OPFS 内の `usm.sqlite`
- `chrome.storage.local` に保存された設定
- `chrome.storage.session` に保存された一時状態

### 手動でのエクスポート・削除

USM ダッシュボードから以下の操作が可能です。

- モニター設定のエクスポート（JSON）
- モニターと履歴の個別削除

**注意**: エクスポートされる JSON には `push_token` や `api_key` は含まれません（PBI-29 でマスク済み）。ただし、OPFS SQLite 内にはこれらが平文で保存されています。

---

## 5. パーミッションの必要性

USM が要求するパーミッションは以下の用途で使用されます。

| パーミッション | 用途 |
|---|---|
| `alarms` | 1 分ごとの監視サイクル |
| `notifications` | DOWN / 復旧通知の表示 |
| `storage` | 設定と一時状態の保存 |
| `offscreen` | SQLite Wasm 実行用 Offscreen Document の維持 |
| `host_permissions: <all_urls>` | ユーザー指定の任意 URL への監視リクエスト |
| `externally_connectable: <all_urls>` | Push 型監視のハートビート受信 |

---

## 6. お問い合わせ

本ポリシーについてのご質問は、リポジトリの Issue よりお願いいたします。

---

## Chrome Web Store 公開用サマリー

> Uptime Serverless Monitor は、ユーザーが登録した監視対象 URL の死活情報を **ブラウザ内の SQLite** に保存します。外部へのデータ送信は、ユーザーが任意で設定した **Uptime Serverless Hub（USH）** へのレポート送信時のみに限定され、送信される URL は SHA-256 でハッシュ化されています。生の URL や認証情報を第三者に送信することはありません。
