/**
 * Dedicated Worker — SQLite + OPFS via @subframe7536/sqlite-wasm + OPFSCoopSyncVFS
 *
 * MUST run inside a Dedicated Worker (createSyncAccessHandle is not available in SW or main thread).
 * Spawned by src/offscreen/main.ts (Offscreen Document).
 */

import { initSQLite, isOpfsSupported } from '@subframe7536/sqlite-wasm'
import { useOpfsStorage } from '@subframe7536/sqlite-wasm/opfs'
import type { DbRequest, DbResponse, DexieDump } from './protocol'
import { normalizeMonitorType } from '@/shared/types'
import type { Monitor, Heartbeat, Maintenance, RetentionMode } from '@/shared/types'

const DB_PATH = 'usm.sqlite'
const ROLLUP_DAYS  = 7
const HOURLY_DAYS  = 90
const DAILY_MONTHS = 15
const HOUR = 60 * 60 * 1000
const DAY  = 24 * HOUR
const WEEK = 7 * DAY

// 共有カラム定義（DRY違反防止）
const MONITOR_COLUMNS = [
  'name', 'type', 'url', 'hash_mode', 'interval_sec', 'active',
  'max_response_ms', 'keyword', 'keyword_absent', 'json_path',
  'expected_value', 'tags', 'push_token',
]

type SQLiteDB = Awaited<ReturnType<typeof initSQLite>>
type Row = Record<string, unknown>

let _db: SQLiteDB | null = null

async function getDb(): Promise<SQLiteDB> {
  if (_db) return _db

  if (!(await isOpfsSupported())) {
    throw new Error('OPFS is not supported in this environment')
  }

  _db = await initSQLite(useOpfsStorage(DB_PATH))

  await _db.run(`
    CREATE TABLE IF NOT EXISTS monitors (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      name        TEXT    NOT NULL,
      type        TEXT    NOT NULL,
      url         TEXT    NOT NULL,
      hash_mode   TEXT    NOT NULL DEFAULT 'path',
      interval_sec INTEGER NOT NULL DEFAULT 60,
      active      INTEGER NOT NULL DEFAULT 1,
      max_response_ms INTEGER,
      keyword     TEXT,
      keyword_absent INTEGER,
      json_path   TEXT,
      expected_value TEXT,
      tags        TEXT,
      push_token  TEXT
    )
  `)
  await _db.run(`
    CREATE TABLE IF NOT EXISTS heartbeats (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      monitor_id  INTEGER NOT NULL,
      status      INTEGER NOT NULL,
      ping_ms     INTEGER NOT NULL,
      message     TEXT    NOT NULL,
      time        INTEGER NOT NULL
    )
  `)
  await _db.run(`CREATE INDEX IF NOT EXISTS idx_hb_monitor_time ON heartbeats (monitor_id, time)`)
  await _db.run(`CREATE INDEX IF NOT EXISTS idx_hb_monitor_id ON heartbeats (monitor_id, id)`)
  await _db.run(`
    CREATE TABLE IF NOT EXISTS heartbeats_hourly (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      monitor_id  INTEGER NOT NULL,
      hour        INTEGER NOT NULL,
      avg_ping_ms REAL    NOT NULL,
      up_count    INTEGER NOT NULL,
      total_count INTEGER NOT NULL,
      UNIQUE (monitor_id, hour)
    )
  `)
  await _db.run(`CREATE INDEX IF NOT EXISTS idx_hh_monitor_hour ON heartbeats_hourly (monitor_id, hour)`)
  await _db.run(`
    CREATE TABLE IF NOT EXISTS heartbeats_daily (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      monitor_id  INTEGER NOT NULL,
      day         INTEGER NOT NULL,
      avg_ping_ms REAL    NOT NULL,
      up_count    INTEGER NOT NULL,
      total_count INTEGER NOT NULL,
      UNIQUE (monitor_id, day)
    )
  `)
  await _db.run(`CREATE INDEX IF NOT EXISTS idx_hd_monitor_day ON heartbeats_daily (monitor_id, day)`)
  await _db.run(`
    CREATE TABLE IF NOT EXISTS heartbeats_weekly (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      monitor_id  INTEGER NOT NULL,
      week        INTEGER NOT NULL,
      avg_ping_ms REAL    NOT NULL,
      up_count    INTEGER NOT NULL,
      total_count INTEGER NOT NULL,
      UNIQUE (monitor_id, week)
    )
  `)
  await _db.run(`CREATE INDEX IF NOT EXISTS idx_hw_monitor_week ON heartbeats_weekly (monitor_id, week)`)
  await _db.run(`
    CREATE TABLE IF NOT EXISTS maintenances (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      title       TEXT    NOT NULL,
      monitor_ids TEXT    NOT NULL DEFAULT '[]',
      type        TEXT    NOT NULL,
      weekdays    TEXT,
      start_time  TEXT,
      duration_minutes INTEGER,
      start_at    INTEGER,
      end_at      INTEGER
    )
  `)

  return _db
}

function monitorToValues(m: Monitor): (string | number | null)[] {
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

function rowToMonitor(row: Row): Monitor {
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

function rowToHeartbeat(row: Row): Heartbeat {
  return {
    id: row.id as number,
    monitor_id: row.monitor_id as number,
    status: (row.status as number) as 0 | 1,
    ping_ms: row.ping_ms as number,
    message: row.message as string,
    time: row.time as number,
  }
}

function rowToMaintenance(row: Row): Maintenance {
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

async function batchInsert(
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

async function withTransaction<T>(db: SQLiteDB, fn: () => Promise<T>): Promise<T> {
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

export function resetWorkerDb(): void {
  _db = null
}

// Serialize all DB-mutating requests so that only one handle() runs at a time.
// This prevents interleaved awaits from observing intermediate transaction
// states (e.g. monitors.getAll returning an empty list while db.migrate is
// between DELETE and INSERT). db.ping bypasses the queue so liveness checks
// stay responsive even when a long migration is queued.
let _queue = Promise.resolve()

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
      case 'db.ping':
        return { ok: true, data: 'pong' }

      case 'monitors.getAll': {
        const rows = await db.run('SELECT * FROM monitors ORDER BY id ASC')
        return { ok: true, data: (rows ?? []).map(rowToMonitor) }
      }

      case 'monitors.getByPushToken': {
        const rows = await db.run(
          'SELECT * FROM monitors WHERE push_token = ? AND active = 1 LIMIT 1',
          [req.token]
        )
        return { ok: true, data: rows?.[0] ? rowToMonitor(rows[0]) : null }
      }

      case 'monitors.add': {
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

      case 'monitors.update': {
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

      case 'monitors.delete': {
        return withTransaction(db, async () => {
          await db.run('DELETE FROM monitors WHERE id = ?', [req.id])
          await db.run('DELETE FROM heartbeats WHERE monitor_id = ?', [req.id])
          return { ok: true, data: null }
        })
      }

      case 'heartbeats.add': {
        const h = req.payload
        await db.run(
          'INSERT INTO heartbeats (monitor_id,status,ping_ms,message,time) VALUES (?,?,?,?,?)',
          [h.monitor_id, h.status, h.ping_ms, h.message, h.time]
        )
        const rows = await db.run('SELECT last_insert_rowid() as id')
        const id = (rows?.[0]?.id ?? 0) as number
        return { ok: true, data: { ...h, id } }
      }

      case 'heartbeats.query': {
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

      case 'heartbeats.recent': {
        const rows = await db.run(
          'SELECT * FROM heartbeats WHERE monitor_id = ? ORDER BY time DESC LIMIT ?',
          [req.monitor_id, req.limit]
        )
        return { ok: true, data: (rows ?? []).map(rowToHeartbeat) }
      }

      case 'heartbeats.latestAll': {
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

      case 'heartbeats.rollup': {
        const { now, mode } = req
        const cutoff7d  = now - ROLLUP_DAYS  * DAY
        const cutoff90d = now - HOURLY_DAYS  * DAY
        const cutoff15m = now - DAILY_MONTHS * 30 * DAY

        // Step1-2: 生データ → hourly（PBI-25 から継続）
        await db.run(`
          INSERT OR IGNORE INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count)
          SELECT monitor_id, (time / ${HOUR}) * ${HOUR} AS hour,
            AVG(ping_ms), SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END), COUNT(*)
          FROM heartbeats WHERE time < ?
          GROUP BY monitor_id, hour
        `, [cutoff7d])
        await db.run('DELETE FROM heartbeats WHERE time < ?', [cutoff7d])

        if (mode === 'extended') {
          // Step3: hourly → daily（90日超）
          await db.run(`
            INSERT OR IGNORE INTO heartbeats_daily (monitor_id, day, avg_ping_ms, up_count, total_count)
            SELECT monitor_id, (hour / ${DAY}) * ${DAY} AS day,
              AVG(avg_ping_ms), SUM(up_count), SUM(total_count)
            FROM heartbeats_hourly WHERE hour < ?
            GROUP BY monitor_id, day
          `, [cutoff90d])
          await db.run('DELETE FROM heartbeats_hourly WHERE hour < ?', [cutoff90d])

          // Step4: daily → weekly（15ヶ月超）
          await db.run(`
            INSERT OR IGNORE INTO heartbeats_weekly (monitor_id, week, avg_ping_ms, up_count, total_count)
            SELECT monitor_id, (day / ${WEEK}) * ${WEEK} AS week,
              AVG(avg_ping_ms), SUM(up_count), SUM(total_count)
            FROM heartbeats_daily WHERE day < ?
            GROUP BY monitor_id, week
          `, [cutoff15m])
          await db.run('DELETE FROM heartbeats_daily WHERE day < ?', [cutoff15m])

        } else {
          // compact: hourly を 90日で削除（daily/weekly に触れない）
          await db.run('DELETE FROM heartbeats_hourly WHERE hour < ?', [cutoff90d])
        }

        return { ok: true, data: null }
      }

      case 'maintenances.getAll': {
        const rows = await db.run('SELECT * FROM maintenances ORDER BY id ASC')
        return { ok: true, data: (rows ?? []).map(rowToMaintenance) }
      }

      case 'maintenances.add': {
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

      case 'maintenances.update': {
        const { id, payload } = req
        const mn = payload as Partial<Maintenance>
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

      case 'maintenances.delete': {
        await db.run('DELETE FROM maintenances WHERE id = ?', [req.id])
        return { ok: true, data: null }
      }

      case 'monitors.import': {
        return withTransaction(db, async () => {
          const rows = (req.monitors as Monitor[]).map(m => monitorToValues(m))
          await batchInsert(db, 'monitors', MONITOR_COLUMNS, rows, 100)
          return { ok: true, data: { count: rows.length } }
        })
      }

      case 'db.purge': {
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

      case 'db.tcpRename': {
        return withTransaction(db, async () => {
          await db.run("UPDATE monitors SET type='http-port' WHERE type='tcp'")
          const rows = await db.run('SELECT changes() as count')
          const count = (rows?.[0]?.count as number | undefined) ?? 0
          return { ok: true, data: count }
        })
      }

      case 'db.migrate': {
        const dump = req.dexieData as DexieDump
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

      default:
        return { ok: false, error: `Unknown request type: ${(req as DbRequest).type}` }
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
