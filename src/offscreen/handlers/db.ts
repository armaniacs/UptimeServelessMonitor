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
