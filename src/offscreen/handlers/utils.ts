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
