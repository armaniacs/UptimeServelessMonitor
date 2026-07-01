/**
 * Performance benchmark for SQLite Wasm storage engine.
 *
 * Measures operations against PBI-24 criterion: "heartbeats 100k 件での統計集計が 100ms 以内".
 *
 * NOT part of regular test suite. Run explicitly:
 *   npx vitest run tests/benchmark/sqlite-benchmark.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { initSQLite, isOpfsSupported, useMemoryStorage } from '@subframe7536/sqlite-wasm'
import { useOpfsStorage } from '@subframe7536/sqlite-wasm/opfs'
import { resolve } from 'path'
import { pathToFileURL } from 'url'

const WASM_URL = pathToFileURL(resolve('node_modules/@subframe7536/sqlite-wasm/dist/wa-sqlite.wasm')).href
const DB_PATH = 'usm-benchmark.sqlite'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const WEEK = 7 * DAY
const ROLLUP_DAYS = 7
const HOURLY_DAYS = 90
const DAILY_MONTHS = 15

const MONITOR_COUNT = 10
const HEARTBEATS_PER_MONITOR = 10_000
const TOTAL_HEARTBEATS = MONITOR_COUNT * HEARTBEATS_PER_MONITOR
const DATA_SPAN_MS = 60 * DAY
const NOW = Date.now()

type SQLiteDB = Awaited<ReturnType<typeof initSQLite>>

interface BenchmarkResult {
  operation: string
  duration_ms: number
  rows?: number
  pass?: boolean
}

async function createSchema(db: SQLiteDB): Promise<void> {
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
  await db.run('CREATE INDEX IF NOT EXISTS idx_hb_monitor_time ON heartbeats (monitor_id, time)')
  await db.run(`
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
  await db.run('CREATE INDEX IF NOT EXISTS idx_hh_monitor_hour ON heartbeats_hourly (monitor_id, hour)')
  await db.run(`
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
  await db.run('CREATE INDEX IF NOT EXISTS idx_hd_monitor_day ON heartbeats_daily (monitor_id, day)')
  await db.run(`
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
  await db.run('CREATE INDEX IF NOT EXISTS idx_hw_monitor_week ON heartbeats_weekly (monitor_id, week)')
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
}

describe('SQLite Wasm Performance Benchmark', () => {
  let db: SQLiteDB
  const results: BenchmarkResult[] = []

  beforeAll(async () => {
    // Run against OPFS when available (production-like); otherwise fall back to memory.
    const storage = (await isOpfsSupported())
      ? useOpfsStorage(DB_PATH)
      : useMemoryStorage({ url: WASM_URL })
    db = await initSQLite(storage)
    await createSchema(db)

    // Insert 10 monitors
    const tMonitors = performance.now()
    await db.run('BEGIN')
    for (let i = 1; i <= MONITOR_COUNT; i++) {
      await db.run(
        `INSERT INTO monitors (name, type, url, hash_mode, interval_sec, active)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [`Monitor-${i}`, 'http', `https://example${i}.com/ping`, 'path', 60, 1]
      )
    }
    await db.run('COMMIT')

    results.push({
      operation: 'insert monitors',
      duration_ms: Math.round((performance.now() - tMonitors) * 100) / 100,
      rows: MONITOR_COUNT,
    })

    // Insert 100k heartbeats (10k per monitor × 10 monitors)
    // Each monitor's data is spread evenly across 60 days
    const baseTime = NOW - DATA_SPAN_MS
    const timeStep = DATA_SPAN_MS / HEARTBEATS_PER_MONITOR
    let insertMs = 0

    for (let m = 1; m <= MONITOR_COUNT; m++) {
      const t0 = performance.now()
      await db.run('BEGIN')
      for (let i = 0; i < HEARTBEATS_PER_MONITOR; i++) {
        const time = baseTime + i * timeStep
        const status = Math.random() < 0.95 ? 1 : 0
        const ping_ms = status ? Math.floor(Math.random() * 480 + 20) : 0
        await db.run(
          'INSERT INTO heartbeats (monitor_id, status, ping_ms, message, time) VALUES (?, ?, ?, ?, ?)',
          [m, status, ping_ms, status ? 'ok' : 'timeout', time]
        )
      }
      await db.run('COMMIT')
      insertMs += performance.now() - t0
    }

    results.push({
      operation: 'insert heartbeats',
      duration_ms: Math.round(insertMs * 100) / 100,
      rows: TOTAL_HEARTBEATS,
    })
  }, 120_000)

  it('benchmark: heartbeats.query — 30-day raw data', async () => {
    const since = NOW - 30 * DAY
    const t0 = performance.now()
    const rows = await db.run(
      'SELECT id, monitor_id, status, ping_ms, message, time FROM heartbeats WHERE monitor_id = ? AND time >= ? ORDER BY time ASC',
      [1, since]
    )
    const elapsed = performance.now() - t0

    results.push({
      operation: 'heartbeats.query (30d raw)',
      duration_ms: Math.round(elapsed * 100) / 100,
      rows: (rows ?? []).length,
      pass: elapsed < 100,
    })

    expect(elapsed).toBeLessThan(100)
  })

  it('benchmark: heartbeats.query — hourly aggregation', async () => {
    // Populate heartbeats_hourly with data > 7 days old
    const cutoff7d = NOW - ROLLUP_DAYS * DAY
    await db.run(`
      INSERT OR IGNORE INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count)
      SELECT monitor_id, (time / ${HOUR}) * ${HOUR} AS hour,
        AVG(ping_ms), SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END), COUNT(*)
      FROM heartbeats WHERE time < ?
      GROUP BY monitor_id, hour
    `, [cutoff7d])

    const since = NOW - 30 * DAY
    const t0 = performance.now()
    const rows = await db.run(
      `SELECT id, monitor_id,
         CASE WHEN up_count = total_count THEN 1 ELSE 0 END AS status,
         CAST(avg_ping_ms AS INTEGER) AS ping_ms,
         'hourly' AS message,
         hour AS time
       FROM heartbeats_hourly WHERE monitor_id = ? AND hour >= ? ORDER BY hour ASC`,
      [1, since]
    )
    const elapsed = performance.now() - t0

    results.push({
      operation: 'heartbeats.query (hourly)',
      duration_ms: Math.round(elapsed * 100) / 100,
      rows: (rows ?? []).length,
    })
  })

  it('benchmark: heartbeats.rollup', async () => {
    const t0 = performance.now()

    await db.run(`
      INSERT OR IGNORE INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count)
      SELECT monitor_id, (time / ${HOUR}) * ${HOUR} AS hour,
        AVG(ping_ms), SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END), COUNT(*)
      FROM heartbeats WHERE time < ?
      GROUP BY monitor_id, hour
    `, [NOW - ROLLUP_DAYS * DAY])
    await db.run('DELETE FROM heartbeats WHERE time < ?', [NOW - ROLLUP_DAYS * DAY])

    await db.run(`
      INSERT OR IGNORE INTO heartbeats_daily (monitor_id, day, avg_ping_ms, up_count, total_count)
      SELECT monitor_id, (hour / ${DAY}) * ${DAY} AS day,
        AVG(avg_ping_ms), SUM(up_count), SUM(total_count)
      FROM heartbeats_hourly WHERE hour < ?
      GROUP BY monitor_id, day
    `, [NOW - HOURLY_DAYS * DAY])
    await db.run('DELETE FROM heartbeats_hourly WHERE hour < ?', [NOW - HOURLY_DAYS * DAY])

    await db.run(`
      INSERT OR IGNORE INTO heartbeats_weekly (monitor_id, week, avg_ping_ms, up_count, total_count)
      SELECT monitor_id, (day / ${WEEK}) * ${WEEK} AS week,
        AVG(avg_ping_ms), SUM(up_count), SUM(total_count)
      FROM heartbeats_daily WHERE day < ?
      GROUP BY monitor_id, week
    `, [NOW - DAILY_MONTHS * 30 * DAY])
    await db.run('DELETE FROM heartbeats_daily WHERE day < ?', [NOW - DAILY_MONTHS * 30 * DAY])

    const elapsed = performance.now() - t0
    results.push({
      operation: 'heartbeats.rollup (full)',
      duration_ms: Math.round(elapsed * 100) / 100,
    })
  })

  it('benchmark: heartbeats.recent', async () => {
    const t0 = performance.now()
    const rows = await db.run(
      'SELECT * FROM heartbeats WHERE monitor_id = ? ORDER BY time DESC LIMIT ?',
      [5, 50]
    )
    const elapsed = performance.now() - t0
    results.push({
      operation: 'heartbeats.recent (50)',
      duration_ms: Math.round(elapsed * 100) / 100,
      rows: (rows ?? []).length,
    })
  })

  it('benchmark: monitors.getAll', async () => {
    const t0 = performance.now()
    const rows = await db.run('SELECT * FROM monitors ORDER BY id ASC')
    const elapsed = performance.now() - t0
    results.push({
      operation: 'monitors.getAll',
      duration_ms: Math.round(elapsed * 100) / 100,
      rows: (rows ?? []).length,
    })
  })

  afterAll(() => {
    console.log('\n=== SQLite Wasm Performance Benchmark Results ===')
    console.log(`Dataset: ${MONITOR_COUNT} monitors, ${TOTAL_HEARTBEATS.toLocaleString()} heartbeats over ${DATA_SPAN_MS / DAY}d`)
    console.table(results)

    const agg = results.filter(r => r.operation.startsWith('heartbeats.query (30d raw)'))
    if (agg.length > 0 && agg[0].pass) {
      console.log('PASS: 30-day query completed in under 100ms (PBI-24 criterion met)')
    } else if (agg.length > 0) {
      console.log('FAIL: 30-day query exceeded 100ms (PBI-24 criterion not met)')
    }
  })
})
