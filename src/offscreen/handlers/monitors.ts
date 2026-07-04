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
