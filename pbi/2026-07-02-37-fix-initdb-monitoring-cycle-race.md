# PBI-37: initDb() 完了前の監視サイクル実行を防ぐ

## 背景

`src/background/index.ts` のトップレベルで `initDb()` が `await` されずに呼ばれている:

```ts
initDb().then(() => runIfCooledDown()).catch(() => {})
```

一方、`chrome.alarms.onAlarm` および `chrome.runtime.onMessage` のリスナーは同期的に登録される。`initDb()` が完了する前にアラームが発火するか、`run-now` メッセージを受信すると、`runMonitoringCycle()` が未初期化の DB 状態や未準備の Offscreen Document にアクセスしてしまう。

## 問題

- `initDb()` 中は `db.migrate` / `db.tcpRename` が実行され、DB の内容が一時的に不確定になりうる
- `ensureOffscreen()` が完了していない状態で `send()` すると、冗長な `ensureOffscreen()` 呼び出しやタイムアウトが発生する
- 特に初回インストール直後や Chrome 起動直後に顕在化する

## 目標

`initDb()` が完了するまで監視サイクル（`runMonitoringCycle`）を開始しない。`initDb()` 完了後に初めてアラーム/`run-now` メッセージを処理する。

## 受け入れ基準

- [x] `initDb()` 完了前に `chrome.alarms.onAlarm` が発火しても `runMonitoringCycle()` は実行されない
- [x] `initDb()` 完了前に `run-now` メッセージを受信しても監視サイクルは実行されない
- [x] `initDb()` 完了後に受信したアラーム/メッセージは通常通り処理される
- [x] `initDb()` 失敗時でも、リスナーは以降のイベントを処理し続ける（ただし監視サイクルは `db` 操作可能な範囲で動作する）

## 実装方針

1. `src/background/index.ts` に `let _dbReady = false` のようなフラグを導入
2. アラーム/メッセージハンドラの先頭で `_dbReady` を確認し、未完了なら無視または遅延
3. `initDb().then(...)` 内で `_dbReady = true` を設定
4. `initDb()` 前に到着したアラームは、完了後に `runIfCooledDown()` で初回実行をカバー

### 注意点

- 既存の `runIfCooledDown()` は `lastRunAt` によるクールダウンを持つ。DB 準備完了後の初回実行と整合する必要がある
- テストでは `initDb()` の完了を制御できる必要がある

## テスト方針

- `tests/unit/background-index.test.ts` に `initDb()` 完了前のアラーム発火テストを追加
- `run-now` メッセージの遅延処理テストを追加
- 既存の `initDb failure` テストとの整合を確認

## BDD 受け入れシナリオ

```gherkin
Scenario: DB 初期化中にアラームが発火しても監視サイクルはスキップされる
  Given 拡張がインストールされ `initDb()` が実行中である
  When `chrome.alarms.onAlarm` が発火する
  Then `runMonitoringCycle()` は呼ばれない

Scenario: DB 初期化完了後にアラームが発火すると監視サイクルが実行される
  Given `initDb()` が正常に完了している
  When `chrome.alarms.onAlarm` が発火する
  Then `runMonitoringCycle()` が実行される

Scenario: DB 初期化中の run-now メッセージは無視される
  Given `initDb()` が実行中である
  When `run-now` メッセージを受信する
  Then 監視サイクルは実行されない
```

## Definition of Done

- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] 既存の background-index テストが引き続きパスする
- [x] コードレビュー完了
- [x] `pbi/00-pbi-index.md` 更新済み
