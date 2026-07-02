# PBI-36: SQLite Worker へのリクエストを直列化する

## 背景

`src/offscreen/worker.ts` の `handle()` は各 `onmessage` イベントに対して独立した非同期処理を起動する。複数の `await db.run()` 呼び出しが Worker 内でインターリーブする可能性があり、特に `db.migrate`（`BEGIN` → `DELETE` → `INSERT` → `COMMIT`）のトランザクション中に `monitors.getAll` などの読み取りリクエストが重なると、一貫性のない状態（テーブルが空の期間）を観測できる。

PBI-30 で `db.tcpRename` が追加されたことで、同時実行のエントリポイントが増えた。

## 問題

Dedicated Worker はシングルスレッドだが、非同期 I/O（`await db.run()`）はイベントループをyieldする。そのため:

- トランザクション内の `DELETE` 後、`INSERT` 前に `monitors.getAll` が実行されると空リストを返す
- 並行する書き込みが同時に `BEGIN` を発行すると予期しない動作になる可能性がある
- 現状、ロック機構やキュー機構がない

## 目標

SQLite Worker 内のすべての `handle()` 呼び出しを直列化し、同時に1つのリクエストのみが DB にアクセスできるようにする。これによりトランザクションの分離と一貫性を保証する。

## 受け入れ基準

- [x] 同時に複数のリクエストが来ても、DB 操作は1つずつ順番に実行される
- [x] `db.migrate` 実行中に `monitors.getAll` が呼ばれても、移行前または移行後の一貫した状態が返る（中間状態ではない）
- [x] `db.tcpRename` 実行中に他の書き込みがブロックされ、完了後に順次実行される
- [x] パフォーマンス劣化が許容範囲内（1リクエストあたりのレイテンシは ms オーダーで増加しても問題ない）

## 実装方針

1. `src/offscreen/worker.ts` に Promise ベースのキューまたは mutex を導入
2. `handle()` の先頭で mutex を取得し、処理完了後に解放
3. 既存の `withTransaction` は維持し、トランザクション内の複数クエリを保護

### 候補実装（例）

```ts
let _queue = Promise.resolve()

async function serial<T>(fn: () => Promise<T>): Promise<T> {
  const result = _queue.then(fn)
  _queue = result.catch(() => {})
  return result
}

// handle() 内
return await serial(() => handleRequest(req, db))
```

## テスト方針

- `tests/unit/offscreen-worker.test.ts` に並行リクエストテストを追加
- 多数の `monitors.getAll` と `monitors.add` を同時に発行し、結果の一貫性を検証
- `db.migrate` 中に `monitors.getAll` を発行して中間状態が観測されないことを検証

## BDD 受け入れシナリオ

```gherkin
Scenario: トランザクション中の並行読み取りは一貫した状態を返す
  Given `db.migrate` がトランザクション内で実行中である
  When 同時に `monitors.getAll` が呼ばれる
  Then 移行前の状態または移行後の状態のいずれかが返る
  And 空の中間状態が返されることはない

Scenario: 並行書き込みリクエストは直列化される
  Given 多数の `monitors.add` リクエストが同時に発行される
  When すべてのリクエストが完了する
  Then 各モニターが正しく1回だけ追加されている
```

## Definition of Done

- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] 既存の SQLite Worker テストが引き続きパスする
- [x] コードレビュー完了
- [x] `pbi/00-pbi-index.md` 更新済み
