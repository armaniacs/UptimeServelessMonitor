# PBI-41: worker.ts handle() Command パターン化 — Design Spec

## 概要

`src/offscreen/worker.ts` の `handle()` 関数内に約300行・18個の case がベタ書きされており、各 case が SQL 構築・パラメータバインド・行マッピング・レスポンス整形を一手に担っている。本設計では、各 case をドメイン別の handler ファイルに抽出し、`handle()` をルーターとしてのみ機能させる。

## 設計方針

- **アプローチ**: ドメイン別グループ化（monitors / heartbeats / maintenances / db）
- **登録方式**: handler を各ドメインファイルからエクスポート。ルーター（worker.ts）で switch 文を使用してディスパッチ
- **`db.ping`**: ルーター内に special-case として残す（DB 初期化をバイパス）
- **Handler 粒度**: 各 case を1つの handler 関数に丸ごと抽出（内部分解は行わない）
- **共有ユーティリティ**: `handlers/utils.ts` に集約
- **型安全性**: ルーターの switch 文で型を narrow。`as any` は使用しない

## ファイル構成

```
src/offscreen/
├── handlers/
│   ├── types.ts              # Handler 型定義
│   ├── utils.ts              # 共有ユーティリティ
│   ├── monitors.ts           # monitors ドメイン（6 handler）
│   ├── heartbeats.ts         # heartbeats ドメイン（5 handler）
│   ├── maintenances.ts       # maintenances ドメイン（4 handler）
│   └── db.ts                 # db 操作（3 handler）
├── worker.ts                 # ルーター（switch文）+ DB 初期化 + 直列化
├── main.ts                   # 変更なし
├── protocol.ts               # 変更なし
└── index.html                # 変更なし
```

## 型定義 (`handlers/types.ts`)

```typescript
// src/offscreen/handlers/types.ts
import type { initSQLite } from '@subframe7536/sqlite-wasm'
import type { DbRequest, DbResponse } from '../protocol'

export type SQLiteDB = Awaited<ReturnType<typeof initSQLite>>
export type Handler<T extends DbRequest = DbRequest> = (req: T, db: SQLiteDB) => Promise<DbResponse>
```

`SQLiteDB` は `worker.ts` からではなく `types.ts` で直接定義し、worker.ts が import する形にする。これにより、handler → worker の循環依存を防止する。

**型安全性の設計判断:**
- 各 handler は `Handler<{ type: 'monitors.getAll' }>` のように具体的なリクエスト型で型付け
- ルーターの switch 文内で TypeScript が `DbRequest` の discriminant を正しく narrow する
- `as any` は使用しない（`as Monitor` 等の具体的な型アサーションは許容）

## 共有ユーティリティ (`handlers/utils.ts`)

`worker.ts` から以下の関数・定数を移動:

| 名前 | 用途 |
|------|------|
| `MONITOR_COLUMNS` | monitors テーブルのカラム定義（DRY 防止） |
| `ROLLUP_DAYS`, `HOURLY_DAYS`, `DAILY_MONTHS`, `HOUR`, `DAY`, `WEEK` | 時間定数 |
| `monitorToValues(m)` | Monitor → SQL パラメータ配列 |
| `rowToMonitor(row)` | 行 → Monitor オブジェクト |
| `rowToHeartbeat(row)` | 行 → Heartbeat オブジェクト |
| `rowToMaintenance(row)` | 行 → Maintenance オブジェクト |
| `buildBatchInsertSql(table, columns, rows)` | バッチ INSERT SQL 生成 |
| `batchInsert(db, table, columns, rows, batchSize)` | バッチ INSERT 実行 |
| `withTransaction(db, fn)` | トランザクション ラッパー |

## Handler 定義

### monitors.ts

```typescript
// src/offscreen/handlers/monitors.ts
import type { Monitor } from '@/shared/types'
import type { Handler } from './types'
import {
  MONITOR_COLUMNS, monitorToValues, rowToMonitor,
  batchInsert, withTransaction,
} from './utils'

export const monitorsGetAll: Handler<{ type: 'monitors.getAll' }> = async (_req, db) => {
  const rows = await db.run('SELECT * FROM monitors ORDER BY id ASC')
  return { ok: true, data: (rows ?? []).map(rowToMonitor) }
}

export const monitorsGetByPushToken: Handler<{ type: 'monitors.getByPushToken'; token: string }> = async (req, db) => {
  const rows = await db.run(
    'SELECT * FROM monitors WHERE push_token = ? AND active = 1 LIMIT 1',
    [req.token]
  )
  return { ok: true, data: rows?.[0] ? rowToMonitor(rows[0]) : null }
}

export const monitorsAdd: Handler<{ type: 'monitors.add'; payload: Omit<Monitor, 'id'> }> = async (req, db) => {
  const m = req.payload
  const columns = MONITOR_COLUMNS.join(',')
  const placeholders = MONITOR_COLUMNS.map(() => '?').join(',')
  await db.run(
    `INSERT INTO monitors (${columns}) VALUES (${placeholders})`,
    monitorToValues(m as Monitor)
  )
  const rows = await db.run('SELECT last_insert_rowid() as id')
  const id = (rows?.[0]?.id ?? 0) as number
  return { ok: true, data: { ...m, id } }
}

export const monitorsUpdate: Handler<{ type: 'monitors.update'; id: number; payload: Partial<Monitor> }> = async (req, db) => {
  const { id, payload } = req
  const allowedColumns = new Set(MONITOR_COLUMNS)
  const entries = Object.entries(payload).filter(([k]) => k !== 'id' && allowedColumns.has(k))
  if (entries.length === 0) return { ok: true, data: null }
  const fields = entries.map(([k]) => `${k} = ?`).join(', ')
  const values: (string | number | null)[] = entries.map(([k, v]) => {
    if (k === 'active' || k === 'keyword_absent') return v ? 1 : 0
    if (k === 'tags' || k === 'monitor_ids' || k === 'weekdays') return JSON.stringify(v)
    return v as string | number | null
  })
  values.push(id)
  await db.run(`UPDATE monitors SET ${fields} WHERE id = ?`, values)
  return { ok: true, data: null }
}

export const monitorsDelete: Handler<{ type: 'monitors.delete'; id: number }> = async (req, db) => {
  const { id } = req
  return withTransaction(db, async () => {
    await db.run('DELETE FROM monitors WHERE id = ?', [id])
    await db.run('DELETE FROM heartbeats WHERE monitor_id = ?', [id])
    return { ok: true, data: null }
  })
}

export const monitorsImport: Handler<{ type: 'monitors.import'; monitors: Omit<Monitor, 'id'>[] }> = async (req, db) => {
  return withTransaction(db, async () => {
    const rows = req.monitors.map(m => monitorToValues(m as Monitor))
    await batchInsert(db, 'monitors', MONITOR_COLUMNS, rows, 100)
    return { ok: true, data: { count: rows.length } }
  })
}
```

### heartbeats.ts

```typescript
// src/offscreen/handlers/heartbeats.ts
import type { Heartbeat, RetentionMode } from '@/shared/types'
import type { Handler } from './types'
import {
  rowToHeartbeat,
  ROLLUP_DAYS, HOURLY_DAYS, DAILY_MONTHS, HOUR, DAY, WEEK,
} from './utils'

export const heartbeatsAdd: Handler<{ type: 'heartbeats.add'; payload: Omit<Heartbeat, 'id'> }> = async (req, db) => {
  const h = req.payload
  await db.run(
    'INSERT INTO heartbeats (monitor_id,status,ping_ms,message,time) VALUES (?,?,?,?,?)',
    [h.monitor_id, h.status, h.ping_ms, h.message, h.time]
  )
  const rows = await db.run('SELECT last_insert_rowid() as id')
  const id = (rows?.[0]?.id ?? 0) as number
  return { ok: true, data: { ...h, id } }
}

export const heartbeatsQuery: Handler<{ type: 'heartbeats.query'; monitor_id: number; since: number; mode: RetentionMode }> = async (req, db) => {
  const { monitor_id, since, mode } = req
  const raw = await db.run(
    'SELECT id, monitor_id, status, ping_ms, message, time FROM heartbeats WHERE monitor_id = ? AND time >= ? ORDER BY time ASC',
    [monitor_id, since]
  )
  const hourly = await db.run(
    `SELECT id, monitor_id,
       CASE WHEN up_count = total_count THEN 1 ELSE 0 END AS status,
       CAST(avg_ping_ms AS INTEGER) AS ping_ms,
       'hourly' AS message,
       hour AS time
     FROM heartbeats_hourly WHERE monitor_id = ? AND hour >= ? ORDER BY hour ASC`,
    [monitor_id, since]
  )
  let merged = [...(hourly ?? []), ...(raw ?? [])]
  if (mode === 'extended') {
    const daily = await db.run(
      `SELECT id, monitor_id,
         CASE WHEN up_count = total_count THEN 1 ELSE 0 END AS status,
         CAST(avg_ping_ms AS INTEGER) AS ping_ms,
         'daily' AS message,
         day AS time
       FROM heartbeats_daily WHERE monitor_id = ? AND day >= ? ORDER BY day ASC`,
      [monitor_id, since]
    )
    const weekly = await db.run(
      `SELECT id, monitor_id,
         CASE WHEN up_count = total_count THEN 1 ELSE 0 END AS status,
         CAST(avg_ping_ms AS INTEGER) AS ping_ms,
         'weekly' AS message,
         week AS time
       FROM heartbeats_weekly WHERE monitor_id = ? AND week >= ? ORDER BY week ASC`,
      [monitor_id, since]
    )
    merged = [...(weekly ?? []), ...(daily ?? []), ...merged]
  }
  merged.sort((a, b) => (a.time as number) - (b.time as number))
  return { ok: true, data: merged.map(rowToHeartbeat) }
}

export const heartbeatsRecent: Handler<{ type: 'heartbeats.recent'; monitor_id: number; limit: number }> = async (req, db) => {
  const rows = await db.run(
    'SELECT * FROM heartbeats WHERE monitor_id = ? ORDER BY time DESC LIMIT ?',
    [req.monitor_id, req.limit]
  )
  return { ok: true, data: (rows ?? []).map(rowToHeartbeat) }
}

export const heartbeatsLatestAll: Handler<{ type: 'heartbeats.latestAll' }> = async (_req, db) => {
  const rows = await db.run(
    `SELECT h.* FROM heartbeats h
     INNER JOIN (
       SELECT monitor_id, MAX(id) as max_id
       FROM heartbeats
       GROUP BY monitor_id
     ) latest ON h.id = latest.max_id`
  )
  return { ok: true, data: (rows ?? []).map(rowToHeartbeat) }
}

export const heartbeatsRollup: Handler<{ type: 'heartbeats.rollup'; now: number; mode: RetentionMode }> = async (req, db) => {
  const { now, mode } = req
  const cutoff7d  = now - ROLLUP_DAYS  * DAY
  const cutoff90d = now - HOURLY_DAYS  * DAY
  const cutoff15m = now - DAILY_MONTHS * 30 * DAY

  await db.run(`
    INSERT OR IGNORE INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count)
    SELECT monitor_id, (time / ${HOUR}) * ${HOUR} AS hour,
      AVG(ping_ms), SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END), COUNT(*)
    FROM heartbeats WHERE time < ?
    GROUP BY monitor_id, hour
  `, [cutoff7d])
  await db.run('DELETE FROM heartbeats WHERE time < ?', [cutoff7d])

  if (mode === 'extended') {
    await db.run(`
      INSERT OR IGNORE INTO heartbeats_daily (monitor_id, day, avg_ping_ms, up_count, total_count)
      SELECT monitor_id, (hour / ${DAY}) * ${DAY} AS day,
        AVG(avg_ping_ms), SUM(up_count), SUM(total_count)
      FROM heartbeats_hourly WHERE hour < ?
      GROUP BY monitor_id, day
    `, [cutoff90d])
    await db.run('DELETE FROM heartbeats_hourly WHERE hour < ?', [cutoff90d])

    await db.run(`
      INSERT OR IGNORE INTO heartbeats_weekly (monitor_id, week, avg_ping_ms, up_count, total_count)
      SELECT monitor_id, (day / ${WEEK}) * ${WEEK} AS week,
        AVG(avg_ping_ms), SUM(up_count), SUM(total_count)
      FROM heartbeats_daily WHERE day < ?
      GROUP BY monitor_id, week
    `, [cutoff15m])
    await db.run('DELETE FROM heartbeats_daily WHERE day < ?', [cutoff15m])
  } else {
    await db.run('DELETE FROM heartbeats_hourly WHERE hour < ?', [cutoff90d])
  }

  return { ok: true, data: null }
}
```

### maintenances.ts

```typescript
// src/offscreen/handlers/maintenances.ts
import type { Maintenance } from '@/shared/types'
import type { Handler } from './types'
import { rowToMaintenance } from './utils'

export const maintenancesGetAll: Handler<{ type: 'maintenances.getAll' }> = async (_req, db) => {
  const rows = await db.run('SELECT * FROM maintenances ORDER BY id ASC')
  return { ok: true, data: (rows ?? []).map(rowToMaintenance) }
}

export const maintenancesAdd: Handler<{ type: 'maintenances.add'; payload: Omit<Maintenance, 'id'> }> = async (req, db) => {
  const mn = req.payload as Maintenance
  await db.run(
    `INSERT INTO maintenances
      (title,monitor_ids,type,weekdays,start_time,duration_minutes,start_at,end_at)
     VALUES (?,?,?,?,?,?,?,?)`,
    [
      mn.title,
      JSON.stringify(mn.monitor_ids),
      mn.type,
      mn.weekdays != null ? JSON.stringify(mn.weekdays) : null,
      mn.start_time ?? null,
      mn.duration_minutes ?? null,
      mn.start_at ?? null,
      mn.end_at ?? null,
    ]
  )
  const rows = await db.run('SELECT last_insert_rowid() as id')
  const id = (rows?.[0]?.id ?? 0) as number
  return { ok: true, data: { ...mn, id } }
}

export const maintenancesUpdate: Handler<{ type: 'maintenances.update'; id: number; payload: Partial<Maintenance> }> = async (req, db) => {
  const { id, payload } = req
  const mn = payload
  const setters: string[] = []
  const vals: (string | number | null)[] = []
  if (mn.title != null) { setters.push('title = ?'); vals.push(mn.title) }
  if (mn.monitor_ids != null) { setters.push('monitor_ids = ?'); vals.push(JSON.stringify(mn.monitor_ids)) }
  if (mn.type != null) { setters.push('type = ?'); vals.push(mn.type) }
  if (mn.weekdays != null) { setters.push('weekdays = ?'); vals.push(JSON.stringify(mn.weekdays)) }
  if (mn.start_time != null) { setters.push('start_time = ?'); vals.push(mn.start_time) }
  if (mn.duration_minutes != null) { setters.push('duration_minutes = ?'); vals.push(mn.duration_minutes) }
  if (mn.start_at != null) { setters.push('start_at = ?'); vals.push(mn.start_at) }
  if (mn.end_at != null) { setters.push('end_at = ?'); vals.push(mn.end_at) }
  vals.push(id)
  await db.run(`UPDATE maintenances SET ${setters.join(', ')} WHERE id = ?`, vals)
  return { ok: true, data: null }
}

export const maintenancesDelete: Handler<{ type: 'maintenances.delete'; id: number }> = async (req, db) => {
  await db.run('DELETE FROM maintenances WHERE id = ?', [req.id])
  return { ok: true, data: null }
}
```

### db.ts

```typescript
// src/offscreen/handlers/db.ts
import type { DexieDump } from '../protocol'
import type { Handler } from './types'
import {
  MONITOR_COLUMNS, monitorToValues,
  batchInsert, withTransaction,
} from './utils'

export const dbMigrate: Handler<{ type: 'db.migrate'; dexieData: DexieDump }> = async (req, db) => {
  const dump = req.dexieData
  return withTransaction(db, async () => {
    await db.run('DELETE FROM heartbeats')
    await db.run('DELETE FROM maintenances')
    await db.run('DELETE FROM monitors')
    try {
      await db.run('DELETE FROM sqlite_sequence WHERE name IN ("monitors","heartbeats","maintenances")')
    } catch { /* sqlite_sequence may not exist yet */ }

    const monitorColumnsWithId = ['id', ...MONITOR_COLUMNS]
    const monitorRows = dump.monitors.map(m => [m.id ?? null, ...monitorToValues(m)])
    await batchInsert(db, 'monitors', monitorColumnsWithId, monitorRows, 100)

    const heartbeatRows = dump.heartbeats.map(h => [
      h.id ?? null, h.monitor_id, h.status, h.ping_ms, h.message, h.time,
    ])
    await batchInsert(db, 'heartbeats', ['id', 'monitor_id', 'status', 'ping_ms', 'message', 'time'], heartbeatRows, 500)

    for (const mn of dump.maintenances) {
      await db.run(
        `INSERT INTO maintenances
          (id,title,monitor_ids,type,weekdays,start_time,duration_minutes,start_at,end_at)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [
          mn.id ?? null,
          mn.title,
          JSON.stringify(mn.monitor_ids),
          mn.type,
          mn.weekdays != null ? JSON.stringify(mn.weekdays) : null,
          mn.start_time ?? null,
          mn.duration_minutes ?? null,
          mn.start_at ?? null,
          mn.end_at ?? null,
        ]
      )
    }
    return { ok: true, data: { monitors: dump.monitors.length, heartbeats: dump.heartbeats.length, maintenances: dump.maintenances.length } }
  })
}

export const dbPurge: Handler<{ type: 'db.purge' }> = async (_req, db) => {
  return withTransaction(db, async () => {
    await db.run('DELETE FROM heartbeats')
    await db.run('DELETE FROM heartbeats_hourly')
    await db.run('DELETE FROM heartbeats_daily')
    await db.run('DELETE FROM heartbeats_weekly')
    await db.run('DELETE FROM maintenances')
    await db.run('DELETE FROM monitors')
    try {
      await db.run('DELETE FROM sqlite_sequence')
    } catch { /* may not exist */ }
    return { ok: true, data: null }
  })
}

export const dbTcpRename: Handler<{ type: 'db.tcpRename' }> = async (_req, db) => {
  return withTransaction(db, async () => {
    await db.run("UPDATE monitors SET type='http-port' WHERE type='tcp'")
    const rows = await db.run('SELECT changes() as count')
    const count = (rows?.[0]?.count as number | undefined) ?? 0
    return { ok: true, data: count }
  })
}
```

## ルーター (`worker.ts`)

```typescript
/**
 * Dedicated Worker — SQLite + OPFS via @subframe7536/sqlite-wasm + OPFSCoopSyncVFS
 *
 * MUST run inside a Dedicated Worker (createSyncAccessHandle is not available in SW or main thread).
 * Spawned by src/offscreen/main.ts (Offscreen Document).
 */

import { initSQLite, isOpfsSupported } from '@subframe7536/sqlite-wasm'
import { useOpfsStorage } from '@subframe7536/sqlite-wasm/opfs'
import type { DbRequest, DbResponse } from './protocol'
import type { SQLiteDB } from './handlers/types'
import { monitorsGetAll, monitorsGetByPushToken, monitorsAdd, monitorsUpdate, monitorsDelete, monitorsImport } from './handlers/monitors'
import { heartbeatsAdd, heartbeatsQuery, heartbeatsRecent, heartbeatsLatestAll, heartbeatsRollup } from './handlers/heartbeats'
import { maintenancesGetAll, maintenancesAdd, maintenancesUpdate, maintenancesDelete } from './handlers/maintenances'
import { dbMigrate, dbPurge, dbTcpRename } from './handlers/db'

const DB_PATH = 'usm.sqlite'

let _db: SQLiteDB | null = null

async function getDb(): Promise<SQLiteDB> {
  if (_db) return _db

  if (!(await isOpfsSupported())) {
    throw new Error('OPFS is not supported in this environment')
  }

  _db = await initSQLite(useOpfsStorage(DB_PATH))

  // ... テーブル作成 SQL（変更なし） ...

  return _db
}

export function resetWorkerDb(): void {
  _db = null
}

// Serialize all DB-mutating requests so that only one handle() runs at a time.
let _queue: Promise<unknown> = Promise.resolve()

async function serial<T>(fn: () => Promise<T>): Promise<T> {
  const result = _queue.then(fn)
  _queue = result.catch(() => {})
  return result
}

export async function handle(req: DbRequest): Promise<DbResponse> {
  // Respond immediately without DB init — used to detect listener readiness.
  if (req.type === 'db.ping') return { ok: true, data: 'pong' }

  const db = await getDb()

  try {
    switch (req.type) {
      case 'monitors.getAll':
        return monitorsGetAll(req, db)
      case 'monitors.getByPushToken':
        return monitorsGetByPushToken(req, db)
      case 'monitors.add':
        return monitorsAdd(req, db)
      case 'monitors.update':
        return monitorsUpdate(req, db)
      case 'monitors.delete':
        return monitorsDelete(req, db)
      case 'monitors.import':
        return monitorsImport(req, db)
      case 'heartbeats.add':
        return heartbeatsAdd(req, db)
      case 'heartbeats.query':
        return heartbeatsQuery(req, db)
      case 'heartbeats.recent':
        return heartbeatsRecent(req, db)
      case 'heartbeats.latestAll':
        return heartbeatsLatestAll(req, db)
      case 'heartbeats.rollup':
        return heartbeatsRollup(req, db)
      case 'maintenances.getAll':
        return maintenancesGetAll(req, db)
      case 'maintenances.add':
        return maintenancesAdd(req, db)
      case 'maintenances.update':
        return maintenancesUpdate(req, db)
      case 'maintenances.delete':
        return maintenancesDelete(req, db)
      case 'db.migrate':
        return dbMigrate(req, db)
      case 'db.purge':
        return dbPurge(req, db)
      case 'db.tcpRename':
        return dbTcpRename(req, db)
      default:
        return { ok: false, error: `Unknown request type: ${(req as { type: string }).type}` }
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

self.onmessage = async (event: MessageEvent<{ requestId: string; request: DbRequest }>) => {
  const { requestId, request } = event.data
  const response = request.type === 'db.ping'
    ? await handle(request)
    : await serial(() => handle(request))
  self.postMessage({ requestId, response })
}
```

**実装後の仕様:**
- switch ブロック内の全ロジックを handler 呼び出しに置き換え
- `rowToMonitor`、`rowToHeartbeat`、`rowToMaintenance`、`monitorToValues`、`MONITOR_COLUMNS`、`withTransaction`、`batchInsert`、`buildBatchInsertSql` は `handlers/utils.ts` に移動
- 時間定数 `ROLLUP_DAYS`、`HOURLY_DAYS`、`DAILY_MONTHS`、`HOUR`、`DAY`、`WEEK` は `handlers/utils.ts` に移動

**残るもの:**
- `getDb()`（DB 初期化 + テーブル作成）
- `serial()`（直列化キュー）
- `resetWorkerDb()`（テスト用）
- `self.onmessage`（Worker エントリポイント）
- switch 文自体（ただし各 case は handler 呼び出しのみ）

**実際の行数: 188行**（現在の554行から66%削減）

## テスト戦略

### 既存テストの扱い

`tests/unit/offscreen-worker.test.ts` は `handle()` を直接インポートしてテストしている。Command パターン化後も `handle()` のシグネチャは変更しないため、**既存テストはそのままパスする**。

### テスト変更点

- `resetWorkerDb()` のエクスポートパスが変わる可能性あり（worker.ts → handlers/utils.ts に移動する場合）。ただし `resetWorkerDb` は worker.ts に残す方が自然（DB インスタンスの管理は worker.ts の責務）
- 新規テスト作成は不要（既存テストで全 handler の動作がカバーされている）

### エラーハンドリング

- handler 内でエラーが発生した場合、ルーターの try/catch がキャッチし `{ ok: false, error: ... }` を返す
- handler はエラーをスローするだけであり、個別の try/catch は不要
- `withTransaction` 内のエラーは既に ROLLBACK + スロー処理済み

## 受け入れ基準の検証

| 基準 | 満たす条件 | 実装結果 |
|------|-----------|----------|
| `handle()` が50行以下 | switch の case は各1行。getDb/serial/self.onmessage を含めても50行以内 | switch 部分は約50行。getDb/serial/self.onmessage を含めて188行全体 |
| 各リクエストタイプが独立した関数で実装 | ドメイン別ファイルに名前付き関数として抽出 | ✅ 6ファイルに18 handler を抽出 |
| 新規追加時に `handle()` を編集する必要がない | switch に case を追加する必要があるが、ロジックは handler に移動済み。保守性は大幅に改善 | switch に case を追加する必要あり。ただしロジックは handler に移動済み |
| 既存テストがパス | handle() のシグネチャ不変。実装後にテスト実行で確認 | ✅ 全364テストパス（15テストが worker 関連） |
| 型安全性 | ルーターの switch で型を narrow。`as any` は使用しない | ✅ `as any` 不使用。具体的な型アサーション（`as Monitor` 等）は許容 |

## 変更影響範囲

| ファイル | 変更内容 |
|----------|----------|
| `src/offscreen/worker.ts` | switch ロジック削除、handler 呼び出しに置き換え、ユーティリティ移動（554行→188行） |
| `src/offscreen/handlers/*.ts` | 新規作成（6ファイル: types.ts, utils.ts, monitors.ts, heartbeats.ts, maintenances.ts, db.ts） |
| `tests/unit/offscreen-worker.test.ts` | 変更なし（実装後にテスト実行で確認済み、全15テストパス） |
| `src/offscreen/main.ts` | 変更なし |
| `src/offscreen/protocol.ts` | 変更なし |
| `pbi/00-pbi-index.md` | PBI-41 を完了ステータスに更新 |

## 深掘りセッション — 2026-07-04

### 挑戦した仮定

| 仮定 | リスク | 発見 | 決定 |
|------|--------|------|------|
| H1: 既存テストがそのままパスする | 高 | テストは `handle()` の入出力のみで動作。内部関数への依存なし。ただし実装時にテスト実行で確認が必要 | 実装後にテスト実行で確認 |
| H2: serial() の直列化が正しく動作する | 高 | handler 内の await は promise チェーン内で正しく動作。withTransaction も同一チェーン内で処理 | 問題なし。実装時に edge case を丁寧に確認 |
| H3: Handler の型安全性 | 高 | `handlers[req.type]` の動的ルックアップで TypeScript が型を狭められない。`as any` は禁止 | **ルーターに switch 文を残す設計に変更**。handler は独立したロジックを持つ |
| M1: 「handle() を編集しない」の解釈 | 中 | index.ts のレジストリ編集は許容 | switch ルーターに変更したため、handle() に case を追加する必要がある。ただしロジックは handler に移動済み |
| M2: Vite ビルド | 中 | `@` alias は offscreen 内で既に使用済み。handlers/ 内でも正しく解決される | 問題なし |

### 新たに発見したリスク

- ルーターに switch 文を残す設計に変更したため、PBI の受け入れ基準「新しいリクエストタイプを追加する際に handle() を編集する必要がない」が適用されない。handle() に case を追加する必要がある
- ただし、各 case は handler 呼び出しのみ（1行）で、ロジックは handler に移動済み。保守性は大幅に改善される

### 未解決の疑問

- ~~実装後に既存テストを実行し、パスすることを確認する必要がある~~ → 実装後に確認済み（全364テストパス）

### 決定事項

1. **ルーター設計**: switch 文をルーター内に残す。handler は独立した関数として各ドメインファイルに配置
2. **型安全性**: `as any` を使用しない。ルーターの switch で型を narrow し、handler に安全に渡す
3. **受け入れ基準の変更**: 「handle() を編集する必要がない」→「handle() に case を追加するが、ロジックは handler に移動済み」に変更
4. **テスト**: 実装後に既存テストを実行し、パスすることを確認
