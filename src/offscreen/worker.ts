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

export function resetWorkerDb(): void {
  _db = null
}

// Serialize all DB-mutating requests so that only one handle() runs at a time.
// This prevents interleaved awaits from observing intermediate transaction
// states (e.g. monitors.getAll returning an empty list while db.migrate is
// between DELETE and INSERT). db.ping bypasses the queue so liveness checks
// stay responsive even when a long migration is queued.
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
