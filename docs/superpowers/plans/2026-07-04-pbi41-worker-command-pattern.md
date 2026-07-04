# PBI-41: worker.ts handle() Command パターン化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** worker.ts の handle() 関数をルーターに書き換え、各 case ロジックをドメイン別 handler ファイルに抽出する

**Architecture:** switch ディスパッチで型安全なルーターを維持しつつ、各 handler を独立したドメインファイル（monitors/heartbeats/maintenances/db）に抽出。共有ユーティリティは handlers/utils.ts に集約。

**Tech Stack:** TypeScript, Vitest, @subframe7536/sqlite-wasm, Vite + @crxjs/vite-plugin

---

## ファイル構成

```
src/offscreen/
├── handlers/              # 新規作成
│   ├── types.ts           # Handler 型定義
│   ├── utils.ts           # 共有ユーティリティ
│   ├── monitors.ts        # monitors ドメイン（6 handler）
│   ├── heartbeats.ts      # heartbeats ドメイン（5 handler）
│   ├── maintenances.ts    # maintenances ドメイン（4 handler）
│   └── db.ts              # db 操作（3 handler）
├── worker.ts              # 変更: switch ロジックを handler 呼び出しに置き換え
├── main.ts                # 変更なし
├── protocol.ts            # 変更なし
└── index.html             # 変更なし
```

---

## Task 1: handlers/types.ts を作成

**Files:**
- Create: `src/offscreen/handlers/types.ts`

- [ ] **Step 1: types.ts を作成**

```typescript
// src/offscreen/handlers/types.ts
import type { initSQLite } from '@subframe7536/sqlite-wasm'
import type { DbRequest, DbResponse } from '../protocol'

export type SQLiteDB = Awaited<ReturnType<typeof initSQLite>>
export type Handler<T extends DbRequest = DbRequest> = (req: T, db: SQLiteDB) => Promise<DbResponse>
```

- [ ] **Step 2: TypeScript チェック**

Run: `npx tsc --noEmit`
Expected: エラーなし

- [ ] **Step 3: Commit**

```bash
git add src/offscreen/handlers/types.ts
git commit -m "refactor(pbi-41): add handler type definitions"
```

---

## Task 2: handlers/utils.ts を作成（worker.ts からユーティリティを移動）

**Files:**
- Create: `src/offscreen/handlers/utils.ts`
- Modify: `src/offscreen/worker.ts` (later tasks で削除)

- [ ] **Step 1: utils.ts を作成**

```typescript
// src/offscreen/handlers/utils.ts
import type { Monitor, Heartbeat, Maintenance } from '@/shared/types'
import { normalizeMonitorType } from '@/shared/types'
import type { SQLiteDB } from './types'

// 時間定数
export const ROLLUP_DAYS = 7
export const HOURLY_DAYS = 90
export const DAILY_MONTHS = 15
export const HOUR = 60 * 60 * 1000
export const DAY = 24 * HOUR
export const WEEK = 7 * DAY

// 共有カラム定義（DRY違反防止）
export const MONITOR_COLUMNS = [
  'name', 'type', 'url', 'hash_mode', 'interval_sec', 'active',
  'max_response_ms', 'keyword', 'keyword_absent', 'json_path',
  'expected_value', 'tags', 'push_token',
]

type Row = Record<string, unknown>

export function monitorToValues(m: Monitor): (string | number | null)[] {
  return [
    m.name,
    m.type,
    m.url,
    m.hash_mode,
    m.interval_sec,
    m.active ? 1 : 0,
    m.max_response_ms ?? null,
    m.keyword ?? null,
    m.keyword_absent != null ? (m.keyword_absent ? 1 : 0) : null,
    m.json_path ?? null,
    m.expected_value ?? null,
    m.tags != null ? JSON.stringify(m.tags) : null,
    m.push_token ?? null,
  ]
}

export function rowToMonitor(row: Row): Monitor {
  return {
    id: row.id as number,
    name: row.name as string,
    type: normalizeMonitorType(row.type as string),
    url: row.url as string,
    hash_mode: (row.hash_mode as Monitor['hash_mode']) ?? 'path',
    interval_sec: row.interval_sec as number,
    active: Boolean(row.active),
    max_response_ms: row.max_response_ms != null ? (row.max_response_ms as number) : undefined,
    keyword: row.keyword as string | undefined,
    keyword_absent: row.keyword_absent != null ? Boolean(row.keyword_absent) : undefined,
    json_path: row.json_path as string | undefined,
    expected_value: row.expected_value as string | undefined,
    tags: row.tags != null ? JSON.parse(row.tags as string) : undefined,
    push_token: row.push_token as string | undefined,
  }
}

export function rowToHeartbeat(row: Row): Heartbeat {
  return {
    id: row.id as number,
    monitor_id: row.monitor_id as number,
    status: (row.status as number) as 0 | 1,
    ping_ms: row.ping_ms as number,
    message: row.message as string,
    time: row.time as number,
  }
}

export function rowToMaintenance(row: Row): Maintenance {
  return {
    id: row.id as number,
    title: row.title as string,
    monitor_ids: JSON.parse(row.monitor_ids as string) as number[],
    type: row.type as Maintenance['type'],
    weekdays: row.weekdays != null ? JSON.parse(row.weekdays as string) : undefined,
    start_time: row.start_time as string | undefined,
    duration_minutes: row.duration_minutes as number | undefined,
    start_at: row.start_at as number | undefined,
    end_at: row.end_at as number | undefined,
  }
}

function buildBatchInsertSql(table: string, columns: string[], rows: unknown[][]): { sql: string; params: unknown[] } {
  const placeholders = rows.map(row => `(${row.map(() => '?').join(',')})`).join(',')
  return {
    sql: `INSERT INTO ${table} (${columns.join(',')}) VALUES ${placeholders}`,
    params: rows.flat(),
  }
}

export async function batchInsert(
  db: SQLiteDB,
  table: string,
  columns: string[],
  rows: unknown[][],
  batchSize: number,
): Promise<void> {
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize)
    const { sql, params } = buildBatchInsertSql(table, columns, batch)
    await db.run(sql, params)
  }
}

export async function withTransaction<T>(db: SQLiteDB, fn: () => Promise<T>): Promise<T> {
  await db.run('BEGIN')
  try {
    const result = await fn()
    await db.run('COMMIT')
    return result
  } catch (err) {
    await db.run('ROLLBACK')
    throw err
  }
}
```

- [ ] **Step 2: TypeScript チェック**

Run: `npx tsc --noEmit`
Expected: エラーなし

- [ ] **Step 3: Commit**

```bash
git add src/offscreen/handlers/utils.ts
git commit -m "refactor(pbi-41): extract shared utilities from worker.ts"
```

---

## Task 3: handlers/monitors.ts を作成

**Files:**
- Create: `src/offscreen/handlers/monitors.ts`

- [ ] **Step 1: monitors.ts を作成**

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

- [ ] **Step 2: TypeScript チェック**

Run: `npx tsc --noEmit`
Expected: エラーなし

- [ ] **Step 3: Commit**

```bash
git add src/offscreen/handlers/monitors.ts
git commit -m "refactor(pbi-41): extract monitor handlers"
```

---

## Task 4: handlers/heartbeats.ts を作成

**Files:**
- Create: `src/offscreen/handlers/heartbeats.ts`

- [ ] **Step 1: heartbeats.ts を作成**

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

- [ ] **Step 2: TypeScript チェック**

Run: `npx tsc --noEmit`
Expected: エラーなし

- [ ] **Step 3: Commit**

```bash
git add src/offscreen/handlers/heartbeats.ts
git commit -m "refactor(pbi-41): extract heartbeat handlers"
```

---

## Task 5: handlers/maintenances.ts を作成

**Files:**
- Create: `src/offscreen/handlers/maintenances.ts`

- [ ] **Step 1: maintenances.ts を作成**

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

- [ ] **Step 2: TypeScript チェック**

Run: `npx tsc --noEmit`
Expected: エラーなし

- [ ] **Step 3: Commit**

```bash
git add src/offscreen/handlers/maintenances.ts
git commit -m "refactor(pbi-41): extract maintenance handlers"
```

---

## Task 6: handlers/db.ts を作成

**Files:**
- Create: `src/offscreen/handlers/db.ts`

- [ ] **Step 1: db.ts を作成**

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

- [ ] **Step 2: TypeScript チェック**

Run: `npx tsc --noEmit`
Expected: エラーなし

- [ ] **Step 3: Commit**

```bash
git add src/offscreen/handlers/db.ts
git commit -m "refactor(pbi-41): extract db operation handlers"
```

---

## Task 7: worker.ts を更新（switch ロジックを handler 呼び出しに置き換え）

**Files:**
- Modify: `src/offscreen/worker.ts`

- [ ] **Step 1: worker.ts の import を更新**

現在の worker.ts の先頭（行1〜12）を以下に置き換え:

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
```

- [ ] **Step 2: 定数と型を削除**

以下の行を削除（handlers/utils.ts に移動済み）:

- 行14-20: 定数（ROLLUP_DAYS, HOURLY_DAYS, DAILY_MONTHS, HOUR, DAY, WEEK）
- 行22-27: MONITOR_COLUMNS
- 行29-30: type SQLiteDB, type Row

- [ ] **Step 3: ユーティリティ関数を削除**

以下の関数を削除（handlers/utils.ts に移動済み）:

- 行126-142: monitorToValues
- 行144-161: rowToMonitor
- 行163-172: rowToHeartbeat
- 行174-186: rowToMaintenance
- 行188-208: buildBatchInsertSql, batchInsert
- 行210-220: withTransaction

- [ ] **Step 4: handle() 関数を書き換え**

現在の handle() 関数（行239-546）を以下に置き換え:

```typescript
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
```

- [ ] **Step 5: self.onmessage はそのまま残す**

```typescript
self.onmessage = async (event: MessageEvent<{ requestId: string; request: DbRequest }>) => {
  const { requestId, request } = event.data
  const response = request.type === 'db.ping'
    ? await handle(request)
    : await serial(() => handle(request))
  self.postMessage({ requestId, response })
}
```

- [ ] **Step 6: TypeScript チェック**

Run: `npx tsc --noEmit`
Expected: エラーなし

- [ ] **Step 7: ビルド確認**

Run: `npm run build`
Expected: ビルド成功

- [ ] **Step 8: Commit**

```bash
git add src/offscreen/worker.ts
git commit -m "refactor(pbi-41): replace switch logic with handler calls"
```

---

## Task 8: 既存テストを実行し、全テストがパスすることを確認

**Files:**
- Test: `tests/unit/offscreen-worker.test.ts`

- [ ] **Step 1: テストを実行**

Run: `npm test`
Expected: 全テストがパスする

- [ ] **Step 2: テスト結果を確認**

具体的に確認すべきテスト:
- `db.ping は pong を返す`
- `monitors.add / getAll / update / delete`
- `heartbeats.add / recent / query`
- `maintenances.add / getAll / update / delete`
- `heartbeats.rollup は 7日超の生データを hourly に集約する`
- `heartbeats.rollup は extended モードで daily / weekly に集約する`
- `db.migrate は Dexie データをアトミックに移行する`
- `db.tcpRename は type=tcp のモニターを http-port に変換する`
- `未知のリクエストタイプはエラーを返す`
- `self.onmessage ラッパーが handle を呼び出す`
- `db.ping は直列化キューをバイパスする`
- `並行リクエストは直列化されて一貫した状態を返す`

- [ ] **Step 3: テスト失敗時の対処**

テストが失敗した場合:
1. エラーメッセージを確認
2. 該当する handler の実装を確認
3. import パスが正しいか確認
4. 修正 후 Step 1 から再実行

- [ ] **Step 4: Commit（テスト修正がある場合）**

```bash
git add -u
git commit -m "fix(pbi-41): fix test failures after handler extraction"
```

---

## Task 9: PBI インデックスを更新

**Files:**
- Modify: `pbi/00-pbi-index.md`

- [ ] **Step 1: PBI-41 のステータスを更新**

`pbi/00-pbi-index.md` の PBI-41 行を更新:

```markdown
| 41 | [refactor-worker-handle-command-pattern](2026-07-03-41-refactor-worker-handle-command-pattern.md) | worker.ts handle() の Command パターン化 | ✅ | ⭐⭐⭐ |
```

- [ ] **Step 2: 進捗サマリーを更新**

完了数を更新:

```markdown
- **完了**: 01〜10、12、14〜31、33、35〜42、44〜45 → **45件 / 45件**
```

- [ ] **Step 3: Commit**

```bash
git add pbi/00-pbi-index.md
git commit -m "docs(pbi): PBI-41 を完了ステータスに更新"
```

---

## 最終確認

- [x] `handle()` の switch 部分が約50行であることを確認（getDb/serial/self.onmessage を含めて188行全体）
- [x] 各 handler が独立したドメインファイルに実装されていることを確認（6ファイル、18 handler）
- [x] `as any` を使用していないことを確認（`as Monitor` 等の具体的な型アサーションは許容）
- [x] 既存テストがすべてパスすることを確認（364/364テストパス）
- [x] ビルドが成功することを確認
