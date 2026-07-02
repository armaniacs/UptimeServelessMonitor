# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.6.1] - 2026-07-03

### Added

- **PBI-32 UI文字列の i18n 化**: `chrome.i18n.getMessage()` を使用した多言語対応基盤を導入。日本語（`_locales/ja/messages.json`）と英語（`_locales/en/messages.json`）のメッセージカタログを作成。主要コンポーネント（MonitorList、AddMonitorModal、SettingsPanel、MaintenancePanel、MonitorCard）のハードコードされた日本語文字列を `t()` 関数経由で参照するように移行。テスト環境では `tests/helpers/chrome-mock.ts` で i18n モックを提供。
- **PBI-38 ステータスページと通知文言の i18n 化**: ステータスページ（`src/status/App.vue`）と通知文言（`src/background/index.ts`）を i18n 化。ステータスページの「全システム正常稼働中」「一部障害発生」「大規模障害発生」などの文字列と、通知の「ダウンしました」「ダウンしています」「復旧しました」などの文言を多言語対応。

### Fixed

- **PBI-39 HTTP-PORT モニターの URL バリデーション強化**: `http-port` タイプでパスを含む URL（例: `example.com/path/to/api`）が入力された場合、明確なエラーメッセージを表示するようにバリデーションを追加。パスを含む URL を監視したい場合は HTTP モニターを使用するよう案内。

## [0.5.4] - 2026-07-02

### Fixed

- **PBI-37 initDb 完了前の監視サイクル実行を防ぐ**: `src/background/index.ts` に `_dbReady` フラグを導入。`initDb()` 完了前に `chrome.alarms.onAlarm` や `run-now` メッセージが発生しても `runMonitoringCycle()` を実行しない。`initDb()` 失敗時もフラグは立ち、以降のイベントは通常処理される。
- **PBI-36 SQLite Worker リクエスト直列化**: `src/offscreen/worker.ts` に Promise ベースのキューを導入。`db.migrate` / `db.tcpRename` などのトランザクション中に `monitors.getAll` などの読み取りが重なって中間状態を観測するのを防ぐ。`db.ping` は生存確認の応答性を保つためキューをバイパス。
- **PBI-35 HTTP Port モニターの IPv6 解析テスト追加**: `[::1]:8080` / `[2001:db8::1]` / `192.168.1.1:8080` などの IPv4/IPv6 アドレスとポートを正しく解析し、`fetch` に `http://[host]:port` 形式で渡すことを検証するテストを追加。解析ロジック自体は PBI-30 で実装済み。

## [0.5.3] - 2026-07-02

### Fixed

- **PBI-34 Offscreen Document 回復機構**: Worker クラッシュ後も監視が自動回復するよう、監視サイクル開始時の `db.ping` 生存確認と、タイムアウト時の `closeDocument()` / `createDocument()` 再作成を追加。
  - ping タイムアウト 5 秒、通常メッセージ送信タイムアウト 10 秒。
  - 最大 3 回まで回復を試行し、それでも復帰しない場合は監視サイクルをスキップして次回アラームを待つ。
- **PBI-33 フォーム入力にラベルを追加**: `AddMonitorModal.vue` / `SettingsPanel.vue` / `MaintenancePanel.vue` の全 `input` / `select` 要素に `<label for>` または `aria-label` を付与。placeholder のみに依存していたスクリーンリーダー操作性を修正。

## [0.5.2] - 2026-07-02

### Added

- **PBI-31 プライバシーポリシー**: Chrome Web Store 公開に必要なプライバシーポリシー（`PRIVACY.md`）を追加。収集データ、保存場所、外部送信条件、データ削除方法を明記。

## [0.5.1] - 2026-07-02

### Security

- **PBI-29 Push heartbeat セキュリティ多層防御**: Push 型モニターのトークン漏洩時のリスクを軽減。
  - 同一 Push トークンからの 60秒間に60回を超えるリクエストをレート制限。
  - トークン照合を定数時間比較に変更し、timing attack によるトークン推測を困難に。
  - 無効トークン・レート制限超過時も成功時と同じ `{ ok: true }` レスポンスを返し、トークン存在の判定を不可能に。

### Fixed

- **PBI-30 TCP モニターを http-port にリネーム**: モニタータイプ名を実態（HTTP fetch ベースのポート疎通確認）に合わせて `http-port` に変更。
  - 内部関数名 `checkTcp` を `checkHttpPort` にリネーム。
  - 既存の `type='tcp'` データは SQLite 起動時に `type='http-port'` に一括更新。
  - Dexie→SQLite 移行、USP インポート時も `tcp` → `http-port` に変換。
  - UI のタイプボタン・説明文を `http-port` に更新。
  - ⚠️ 破壊的変更: 設定エクスポート時に `push_token` と USH の `api_key` が除外されるようになった。インポート後は手動で再入力が必要。

---

## [0.5.0] - 2026-06-28

### Added

- **PBI-25 heartbeats 段階的集約**: 7日間の生データ保持後、1時間集約データを90日間保持する tiered rollup を導入。
- **PBI-26 heartbeats 拡張保持モード**: 1日 / 1週間の段階集約を追加。最大15ヶ月間のデータ保持モードを提供。
- **PBI-26 保持モード設定UI**: エクステンデッドリテンション設定パネルを Dashboard に追加。
- **PBI-27 グラフ線太さ設定**: レスポンスタイムグラフの線の太さを設定パネルから変更可能に（1px/3px/5px）。
- **PBI-28 モニターカード名前クリックで編集**: モニター名・URLをクリックすると編集モーダルが開く。

---

## [0.4.0] - 2026-06-27

### Added

- **PBI-23 SQLite Wasm スパイク**: OPFS パフォーマンス評価、Dedicated Worker による SQLite 動作検証を実施。
- **PBI-24 SQLite Wasm へのDB移行**: Dexie + IndexedDB から OPFS 上の SQLite へ移行。Offscreen Document + Worker アーキテクチャを導入。
- **PBI-13 Push型監視（Dead Man's Switch）**: Push heartbeat による「生存信号」方式の監視を追加。
- **PBI-17 メンテナンス期間設定**: 監視を一時停止するメンテナンスウィンドウを追加。

### Removed

- **PBI-11 SSL証明書有効期限監視**: スパイク調査の結果、`WebRequestSecurityInfo` が Developer flag 未解除では取得不可と判明し、機能追加を断念。

### Fixed

- `cleanup` テストの安定化: 固定 `now` の注入により日付境界起因のフレーキーを解消。

---

## [0.3.0] - 2026-06-26

### Added

- **PBI-09 統計サマリー**: Ping / 稼働率の 24h / 30d / 90d サマリーとタブ切替チャートを追加。
- **PBI-10 Keyword / JSON Query 監視**: `keyword_absent` モード、レスポンス JSON のパス解決 (`resolvePath`) を実装。
- **PBI-12 TCP Port 監視**: `host:port` 形式での TCP 接続確認を追加。
- **PBI-14 モニター編集UI**: AddMonitorModal を編集モード対応に拡張し、既存モニターの再設定が可能に。
- **PBI-15 通知カスタマイズ**: DOWN 再通知間隔の調整、回復通知の ON/OFF を追加。
- **PBI-16 ローカルステータスページ**: サイレント監視ダッシュボード（別内蔵ページ）を追加。
- **PBI-18 モニタータグとフィルタ**: モニターへのタグ付与とタグ別フィルタリングを追加。
- **PBI-19 レスポンスタイム閾値アラート**: `max_response_ms` 超過時に DOWN として記録する閾値アラートを追加。
- **PBI-20 USPインポート**: `usm-config.json` からモニター設定を一括復元するインポート機能を追加。
- **PBI-21 拡張アイコンバッジ**: DOWN 件数を拡張アイコンにリアルタイム反映。
- **PBI-22 WebSocket 監視**: `wss://` ハンドシェイク成否による死活監視を追加。
- Probe Log パネル: モニターカードクリックで生の監視ログを表示。
- 初回登録・再起動・suspend 復帰時に即時監視を実行する即时トリガー。
- `make build/test/dev/clean` を提供する Makefile を追加。

### Fixed

- アラーム未作成時に発生する `active` Boolean 比較バグを修正。

---

## [0.2.0] - 2026-06-25

### Added

- **PBI-02 DOWN検知とChrome通知**: 3回リトライロジックによる DOWN 検知、Chrome 通知を実装。
- **PBI-03 ハートビートバー**: 90日間の稼働履歴をブロック表示。
- **PBI-04 レスポンスタイムグラフ**: Chart.js によるレスポンスタイムの折れ線グラフ。
- **PBI-05 DNS/DoH 監視**: Cloudflare DoH 経由での DNS レコード確認を実装。
- **PBI-06 USH連携レポート**: SHA-256 ハッシュによる USH への匿名レポート送信を実装。
- **PBI-07 USP設定エクスポート**: `usm-config.json` としてモニター設定をダウンロード。
- **PBI-08 データ保持自動管理**: 90日 / 100,000 件を上限に自動クリーンアップ。
- ダッシュボードを popup からフルタブに変更。

### Fixed

- アイコンを有効な PNG（16/48/128px、緑色）に置換。

---

## [0.1.0] - 2026-06-24

### Added

- **PBI-01 HTTP監視 MVP**: プロジェクト基盤、Service Worker、IndexedDB（Dexie）によるモニター管理、ダッシュボードを提供。
- リポジトリ初期化。

---

[0.1.0]: https://github.com/your-username/uptime-serverless-monitor/releases/tag/v0.1.0
[0.2.0]: https://github.com/your-username/uptime-serverless-monitor/releases/tag/v0.2.0
[0.3.0]: https://github.com/your-username/uptime-serverless-monitor/releases/tag/v0.3.0
[0.4.0]: https://github.com/your-username/uptime-serverless-monitor/releases/tag/v0.4.0
[0.5.0]: https://github.com/your-username/uptime-serverless-monitor/releases/tag/v0.5.0
[0.5.1]: https://github.com/your-username/uptime-serverless-monitor/releases/tag/v0.5.1
[0.5.2]: https://github.com/your-username/uptime-serverless-monitor/releases/tag/v0.5.2
[0.5.3]: https://github.com/your-username/uptime-serverless-monitor/releases/tag/v0.5.3
[0.5.4]: https://github.com/your-username/uptime-serverless-monitor/releases/tag/v0.5.4
[0.6.1]: https://github.com/your-username/uptime-serverless-monitor/releases/tag/v0.6.1
