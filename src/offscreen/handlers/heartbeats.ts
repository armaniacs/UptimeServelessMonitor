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
