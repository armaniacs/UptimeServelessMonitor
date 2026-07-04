/**
 * Tests the SQL pruneHeartbeats logic via in-memory SQLite.
 */

import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import { initSQLite, useMemoryStorage } from '@subframe7536/sqlite-wasm'
import { resolve } from 'path'
import { pathToFileURL } from 'url'

const WASM_URL = pathToFileURL(resolve('node_modules/@subframe7536/sqlite-wasm/dist/wa-sqlite.wasm')).href

const DAY = 24 * 60 * 60 * 1000
const RETENTION_DAYS = 90
const MAX_PER_MONITOR = 100_000

type SQLiteDB = Awaited<ReturnType<typeof initSQLite>>

async function pruneHeartbeats(db: SQLiteDB, now: number, maxPerMonitor = MAX_PER_MONITOR): Promise<void> {
  const cutoff = now - RETENTION_DAYS * DAY
  await db.run('DELETE FROM heartbeats WHERE time < ?', [cutoff])

  const monitorRows = await db.run('SELECT DISTINCT monitor_id FROM heartbeats')
  for (const row of monitorRows) {
    const mid = (row as Record<string, unknown>).monitor_id as number
    await db.run(
      `DELETE FROM heartbeats WHERE id IN (
         SELECT id FROM heartbeats WHERE monitor_id = ?
         ORDER BY time ASC
         LIMIT MAX(0, (SELECT COUNT(*) FROM heartbeats WHERE monitor_id = ?) - ?)
       )`,
      [mid, mid, maxPerMonitor]
    )
  }
}

describe('SQL pruneHeartbeats', () => {
  let db: SQLiteDB

  beforeAll(async () => {
    db = await initSQLite(useMemoryStorage({ url: WASM_URL }))
    await db.run(`
      CREATE TABLE IF NOT EXISTS heartbeats (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        monitor_id INTEGER NOT NULL,
        status     INTEGER NOT NULL,
        ping_ms    INTEGER NOT NULL,
        message    TEXT    NOT NULL,
        time       INTEGER NOT NULL
      )
    `)
  }, 30_000)

  beforeEach(async () => {
    await db.run('DELETE FROM heartbeats')
  })

  async function insert(monitorId: number, time: number) {
    await db.run(
      'INSERT INTO heartbeats (monitor_id,status,ping_ms,message,time) VALUES (?,?,?,?,?)',
      [monitorId, 1, 10, 'ok', time]
    )
  }

  async function count(monitorId?: number): Promise<number> {
    const rows = monitorId != null
      ? await db.run('SELECT COUNT(*) as n FROM heartbeats WHERE monitor_id = ?', [monitorId])
      : await db.run('SELECT COUNT(*) as n FROM heartbeats')
    return ((rows as Record<string, unknown>[])[0].n as number)
  }

  it('90日より古いレコードを削除する', async () => {
    const now = Date.now()
    await insert(1, now - 91 * DAY)
    await insert(1, now - 89 * DAY)
    await pruneHeartbeats(db, now)
    expect(await count(1)).toBe(1)
  })

  it('90日ちょうどのレコードは残す', async () => {
    const now = Date.now()
    await insert(1, now - 90 * DAY)
    await pruneHeartbeats(db, now)
    expect(await count(1)).toBe(1)
  })

  it('最新レコードは削除しない', async () => {
    const now = Date.now()
    await insert(1, now - 1000)
    await pruneHeartbeats(db, now)
    expect(await count(1)).toBe(1)
  })

  it('100k+1件の場合、最古の1件を削除する', async () => {
    const now = Date.now()
    const base = now - 30 * DAY
    await db.run('BEGIN')
    for (let i = 0; i < 100_001; i++) {
      await insert(1, base + i * 1000)
    }
    await db.run('COMMIT')
    await pruneHeartbeats(db, now, 100_000)
    expect(await count(1)).toBe(100_000)
  }, 60_000)

  it('monitor_id 別に件数上限を適用する', async () => {
    const now = Date.now()
    const base = now - 30 * DAY
    await db.run('BEGIN')
    for (let i = 0; i < 5; i++) await insert(1, base + i * 1000)
    for (let i = 0; i < 3; i++) await insert(2, base + i * 1000)
    await db.run('COMMIT')
    await pruneHeartbeats(db, now, 3)
    expect(await count(1)).toBe(3)
    expect(await count(2)).toBe(3)
  })

  it('最古から削除し最新を残す', async () => {
    const now = Date.now()
    const base = now - 30 * DAY
    await db.run('BEGIN')
    for (let i = 0; i < 5; i++) await insert(1, base + i * 1000)
    await db.run('COMMIT')
    await pruneHeartbeats(db, now, 3)
    const rows = await db.run('SELECT time FROM heartbeats WHERE monitor_id = 1 ORDER BY time ASC')
    expect((rows[0] as Record<string, unknown>).time).toBe(base + 2 * 1000)
  })
})
