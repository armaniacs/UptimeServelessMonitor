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
