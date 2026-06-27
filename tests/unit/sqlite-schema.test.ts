/**
 * Tests the SQLite schema via @subframe7536/sqlite-wasm in-memory mode.
 * Does NOT use OPFS (not available in jsdom) — validates DDL and CRUD logic.
 */

import { describe, it, expect, beforeAll } from 'vitest'
import { initSQLite, useMemoryStorage } from '@subframe7536/sqlite-wasm'
import { resolve } from 'path'
import { pathToFileURL } from 'url'

type SQLiteDB = Awaited<ReturnType<typeof initSQLite>>

// Node.js environment cannot fetch wasm via relative URL — supply file:// path explicitly
const WASM_URL = pathToFileURL(resolve('node_modules/@subframe7536/sqlite-wasm/dist/wa-sqlite.wasm')).href

describe('SQLite schema', () => {
  let db: SQLiteDB

  beforeAll(async () => {
    db = await initSQLite(useMemoryStorage({ url: WASM_URL }))
    await db.run(`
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
    await db.run(`
      CREATE TABLE IF NOT EXISTS heartbeats (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        monitor_id  INTEGER NOT NULL,
        status      INTEGER NOT NULL,
        ping_ms     INTEGER NOT NULL,
        message     TEXT    NOT NULL,
        time        INTEGER NOT NULL
      )
    `)
    await db.run(`CREATE INDEX IF NOT EXISTS idx_hb_monitor_time ON heartbeats (monitor_id, time)`)
    await db.run(`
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
  }, 30_000)

  it('creates monitors table', async () => {
    const rows = await db.run("SELECT name FROM sqlite_master WHERE type='table' AND name='monitors'")
    expect(rows).toHaveLength(1)
  })

  it('creates heartbeats table with index', async () => {
    const tables = await db.run("SELECT name FROM sqlite_master WHERE type='table' AND name='heartbeats'")
    expect(tables).toHaveLength(1)
    const idx = await db.run("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_hb_monitor_time'")
    expect(idx).toHaveLength(1)
  })

  it('creates maintenances table', async () => {
    const rows = await db.run("SELECT name FROM sqlite_master WHERE type='table' AND name='maintenances'")
    expect(rows).toHaveLength(1)
  })

  it('inserts and retrieves a monitor', async () => {
    await db.run(
      `INSERT INTO monitors (name,type,url,hash_mode,interval_sec,active) VALUES (?,?,?,?,?,?)`,
      ['test', 'http', 'https://example.com', 'path', 60, 1]
    )
    const rows = await db.run('SELECT * FROM monitors WHERE name = ?', ['test'])
    expect(rows.length).toBeGreaterThanOrEqual(1)
    const row = rows[0] as Record<string, unknown>
    expect(row.name).toBe('test')
    expect(row.active).toBe(1)
  })

  it('inserts and queries heartbeats by monitor_id and time', async () => {
    const now = Date.now()
    await db.run('INSERT INTO monitors (name,type,url,hash_mode,interval_sec,active) VALUES (?,?,?,?,?,?)',
      ['hb-test', 'http', 'https://hb.com', 'path', 60, 1])
    const idRows = await db.run('SELECT last_insert_rowid() as id')
    const mid = (idRows[0] as Record<string, unknown>).id as number

    await db.run('BEGIN')
    for (let i = 0; i < 5; i++) {
      await db.run(
        'INSERT INTO heartbeats (monitor_id,status,ping_ms,message,time) VALUES (?,?,?,?,?)',
        [mid, 1, 42, 'ok', now - i * 60_000]
      )
    }
    await db.run('COMMIT')

    const cutoff = now - 3 * 60_000
    const rows = await db.run(
      'SELECT * FROM heartbeats WHERE monitor_id = ? AND time >= ? ORDER BY time DESC',
      [mid, cutoff]
    )
    expect(rows.length).toBeGreaterThanOrEqual(3)
    expect(rows.length).toBeLessThanOrEqual(4)
  })

  it('stores and parses JSON fields (tags)', async () => {
    await db.run(
      'INSERT INTO monitors (name,type,url,hash_mode,interval_sec,active,tags) VALUES (?,?,?,?,?,?,?)',
      ['tagged', 'http', 'https://t.com', 'path', 60, 1, JSON.stringify(['prod', 'api'])]
    )
    const rows = await db.run('SELECT tags FROM monitors WHERE name = ?', ['tagged'])
    const row = rows[0] as Record<string, unknown>
    const tags = JSON.parse(row.tags as string) as string[]
    expect(tags).toEqual(['prod', 'api'])
  })
})
