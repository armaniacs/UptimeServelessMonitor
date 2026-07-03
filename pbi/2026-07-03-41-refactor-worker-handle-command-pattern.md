# PBI-41: worker.ts handle() の Command パターン化

## 背景

Checking Team レビュー（Maintainability Guardian: 70/100）で High 指摘。

## 問題

`src/offscreen/worker.ts` の `handle()` 関数内に約290行・20以上の case がベタ書きされており、各 case が SQL 構築・パラメータバインド・行マッピング・レスポンス整形を一手に担っている。

- 新しいリクエストタイプを追加するたびにこのモノリスを編集する必要があり、変更影響範囲が局所化できていない
- テストも case 単位で独立させにくい
- 単一責任原則に違反

## 目標

`handle()` をルーターとしてのみ機能させ、各 case を独立したファイルまたは同じファイル内の名前付き関数に抽出する。

## 受け入れ基準

- [ ] `handle()` 関数が 50 行以下になる
- [ ] 各リクエストタイプが独立した関数またはファイルで実装される
- [ ] 新しいリクエストタイプを追加する際に `handle()` を編集する必要がない
- [ ] 既存の全テストが引き続きパスする

## 実装方針

### Command パターン

```typescript
// src/offscreen/handlers/types.ts
export type Handler = (req: DbRequest, db: SQLiteDB) => Promise<DbResponse>

// src/offscreen/handlers/monitorsGetAll.ts
export const monitorsGetAll: Handler = async (_req, db) => {
  const rows = await db.run('SELECT * FROM monitors ORDER BY id ASC')
  return { ok: true, data: (rows ?? []).map(rowToMonitor) }
}

// src/offscreen/handlers/index.ts
const handlers: Record<string, Handler> = {
  'monitors.getAll': monitorsGetAll,
  'monitors.add': monitorsAdd,
  // ...
}

// worker.ts の handle()
export async function handle(req: DbRequest): Promise<DbResponse> {
  if (req.type === 'db.ping') return { ok: true, data: 'pong' }
  const db = await getDb()
  const handler = handlers[req.type]
  if (!handler) return { ok: false, error: `Unknown request type: ${req.type}` }
  try {
    return await handler(req, db)
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}
```

## 見積もり

⭐⭐⭐（大、2日以上）

## Definition of Done

- [ ] 全受け入れ基準が満たされている
- [ ] 既存の全テストが引き続きパスする
- [ ] `pbi/00-pbi-index.md` が更新されている
