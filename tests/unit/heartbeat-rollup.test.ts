/**
 * PBI-25: heartbeats rollup logic tests (in-memory SQLite)
 *
 * Validates:
 * - 7日超の生データが heartbeats_hourly に集約される
 * - 集約済みの生データは削除される
 * - 直近7日の生データは集約されない・残る
 * - 90日超の集約データは削除される
 * - 冪等性（重複実行しても結果が同じ）
 * - heartbeatsQuery が生データ＋集約データを UNION して返す
 */

import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import { initSQLite, useMemoryStorage } from '@subframe7536/sqlite-wasm'
import { resolve } from 'path'
import { pathToFileURL } from 'url'

const WASM_URL = pathToFileURL(resolve('node_modules/@subframe7536/sqlite-wasm/dist/wa-sqlite.wasm')).href

const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000
const ROLLUP_DAYS = 7
const RETENTION_DAYS = 90

type SQLiteDB = Awaited<ReturnType<typeof initSQLite>>

async function setupSchema(db: SQLiteDB) {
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
  await db.run(`CREATE INDEX IF NOT EXISTS idx_hb_mt ON heartbeats (monitor_id, time)`)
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
  await db.run(`CREATE INDEX IF NOT EXISTS idx_hh_mh ON heartbeats_hourly (monitor_id, hour)`)
}

async function rollupHeartbeats(db: SQLiteDB, now: number): Promise<void> {
  const cutoff7d = now - ROLLUP_DAYS * DAY
  const cutoff90d = now - RETENTION_DAYS * DAY

  // Step1: 集約（INSERT OR IGNORE で冪等）
  await db.run(`
    INSERT OR IGNORE INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count)
    SELECT
      monitor_id,
      (time / ${HOUR}) * ${HOUR} AS hour,
      AVG(ping_ms)               AS avg_ping_ms,
      SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END) AS up_count,
      COUNT(*)                   AS total_count
    FROM heartbeats
    WHERE time < ?
    GROUP BY monitor_id, hour
  `, [cutoff7d])

  // Step2: 集約済み生データを削除
  await db.run('DELETE FROM heartbeats WHERE time < ?', [cutoff7d])

  // Step3: 90日超の集約データを削除
  await db.run('DELETE FROM heartbeats_hourly WHERE hour < ?', [cutoff90d])
}

// heartbeatsQuery の UNION 実装
async function heartbeatsQuery(db: SQLiteDB, monitorId: number, since: number) {
  // 生データ
  const raw = await db.run(
    'SELECT id, monitor_id, status, ping_ms, message, time, 0 AS is_hourly FROM heartbeats WHERE monitor_id = ? AND time >= ? ORDER BY time ASC',
    [monitorId, since]
  ) as Record<string, unknown>[]

  // 集約データ（hour を time として、up_count/total_count から status を算出）
  const hourly = await db.run(
    `SELECT
       id,
       monitor_id,
       CASE WHEN up_count = total_count THEN 1 ELSE 0 END AS status,
       CAST(avg_ping_ms AS INTEGER) AS ping_ms,
       'hourly' AS message,
       hour AS time,
       1 AS is_hourly,
       up_count,
       total_count
     FROM heartbeats_hourly
     WHERE monitor_id = ? AND hour >= ?
     ORDER BY hour ASC`,
    [monitorId, since]
  ) as Record<string, unknown>[]

  // 時系列マージ（生データが優先されるため、hourlyは生データのない期間のみ）
  return [...hourly, ...raw].sort((a, b) => (a.time as number) - (b.time as number))
}

function makeCounters(db: SQLiteDB) {
  async function countRaw(monitorId?: number): Promise<number> {
    const rows = monitorId != null
      ? await db.run('SELECT COUNT(*) as n FROM heartbeats WHERE monitor_id = ?', [monitorId])
      : await db.run('SELECT COUNT(*) as n FROM heartbeats')
    return ((rows as Record<string, unknown>[])[0].n as number)
  }

  async function countHourly(monitorId?: number): Promise<number> {
    const rows = monitorId != null
      ? await db.run('SELECT COUNT(*) as n FROM heartbeats_hourly WHERE monitor_id = ?', [monitorId])
      : await db.run('SELECT COUNT(*) as n FROM heartbeats_hourly')
    return ((rows as Record<string, unknown>[])[0].n as number)
  }

  return { countRaw, countHourly }
}

describe('rollupHeartbeats', () => {
  let db: SQLiteDB
  let countRaw: (monitorId?: number) => Promise<number>
  let countHourly: (monitorId?: number) => Promise<number>

  beforeAll(async () => {
    db = await initSQLite(useMemoryStorage({ url: WASM_URL }))
    await setupSchema(db)
    ;({ countRaw, countHourly } = makeCounters(db))
  }, 30_000)

  beforeEach(async () => {
    await db.run('DELETE FROM heartbeats')
    await db.run('DELETE FROM heartbeats_hourly')
  })

  async function insertRaw(monitorId: number, time: number, status: 0 | 1 = 1, pingMs = 100) {
    await db.run(
      'INSERT INTO heartbeats (monitor_id, status, ping_ms, message, time) VALUES (?,?,?,?,?)',
      [monitorId, status, pingMs, 'ok', time]
    )
  }

  it('7日超の生データが heartbeats_hourly に集約される', async () => {
    const now = Date.now()
    const base = now - 8 * DAY  // 8日前の1時間
    for (let i = 0; i < 60; i++) {
      await insertRaw(1, base + i * 60_000)
    }

    await rollupHeartbeats(db, now)

    expect(await countHourly(1)).toBeGreaterThanOrEqual(1)
  })

  it('集約後、集約対象の生データは削除される', async () => {
    const now = Date.now()
    await insertRaw(1, now - 8 * DAY)
    await insertRaw(1, now - 1 * DAY)  // 直近1日（集約対象外）

    await rollupHeartbeats(db, now)

    // 8日前の1件は削除、1日前の1件は残る
    expect(await countRaw(1)).toBe(1)
    const remaining = await db.run('SELECT time FROM heartbeats WHERE monitor_id = 1') as Record<string, unknown>[]
    expect((remaining[0].time as number)).toBeGreaterThan(now - 7 * DAY)
  })

  it('直近7日の生データは集約されず残る', async () => {
    const now = Date.now()
    await insertRaw(1, now - 3 * DAY)
    await insertRaw(1, now - 1 * DAY)

    await rollupHeartbeats(db, now)

    expect(await countRaw(1)).toBe(2)
    expect(await countHourly(1)).toBe(0)
  })

  it('90日超の集約データは削除される', async () => {
    const now = Date.now()
    // 91日前に集約行を直接挿入
    await db.run(
      'INSERT INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 91 * DAY, 100, 58, 60]
    )
    // 30日前にも集約行（残るべき）
    await db.run(
      'INSERT INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 30 * DAY, 100, 58, 60]
    )

    await rollupHeartbeats(db, now)

    expect(await countHourly(1)).toBe(1)
    const rows = await db.run('SELECT hour FROM heartbeats_hourly WHERE monitor_id = 1') as Record<string, unknown>[]
    expect((rows[0].hour as number)).toBeGreaterThan(now - 91 * DAY)
  })

  it('冪等性: 重複実行しても heartbeats_hourly の件数が増えない', async () => {
    const now = Date.now()
    const base = now - 8 * DAY
    for (let i = 0; i < 60; i++) {
      await insertRaw(1, base + i * 60_000)
    }

    await rollupHeartbeats(db, now)
    const countAfterFirst = await countHourly(1)

    // 2回目: 生データはもうないが集約行は重複しないはず
    await rollupHeartbeats(db, now)
    const countAfterSecond = await countHourly(1)

    expect(countAfterSecond).toBe(countAfterFirst)
  })

  it('avg_ping_ms / up_count / total_count が正しく計算される', async () => {
    const now = Date.now()
    // 8日前の同じ1時間に3件: UP×2(ping=100,200) + DOWN×1(ping=50)
    const base = now - 8 * DAY
    const hourBase = Math.floor(base / HOUR) * HOUR
    await insertRaw(1, hourBase + 1000, 1, 100)
    await insertRaw(1, hourBase + 2000, 1, 200)
    await insertRaw(1, hourBase + 3000, 0, 50)

    await rollupHeartbeats(db, now)

    const rows = await db.run(
      'SELECT avg_ping_ms, up_count, total_count FROM heartbeats_hourly WHERE monitor_id = 1'
    ) as Record<string, unknown>[]
    expect(rows).toHaveLength(1)
    expect(rows[0].total_count).toBe(3)
    expect(rows[0].up_count).toBe(2)
    expect(Math.round(rows[0].avg_ping_ms as number)).toBe(117)  // (100+200+50)/3
  })

  it('複数 monitor_id を独立して集約する', async () => {
    const now = Date.now()
    await insertRaw(1, now - 8 * DAY)
    await insertRaw(2, now - 8 * DAY)
    await insertRaw(3, now - 1 * DAY)  // 直近（集約なし）

    await rollupHeartbeats(db, now)

    expect(await countHourly(1)).toBe(1)
    expect(await countHourly(2)).toBe(1)
    expect(await countHourly(3)).toBe(0)
    expect(await countRaw(3)).toBe(1)
  })
})

describe('heartbeatsQuery (UNION)', () => {
  let db: SQLiteDB

  beforeAll(async () => {
    db = await initSQLite(useMemoryStorage({ url: WASM_URL }))
    await setupSchema(db)
  }, 30_000)

  beforeEach(async () => {
    await db.run('DELETE FROM heartbeats')
    await db.run('DELETE FROM heartbeats_hourly')
  })

  it('生データと集約データを時系列でマージして返す', async () => {
    const now = Date.now()
    // 30日前の集約行
    await db.run(
      'INSERT INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 30 * DAY, 120, 55, 60]
    )
    // 直近3日の生データ
    await db.run(
      'INSERT INTO heartbeats (monitor_id, status, ping_ms, message, time) VALUES (?,?,?,?,?)',
      [1, 1, 80, 'ok', now - 1 * DAY]
    )

    const since = now - 90 * DAY
    const rows = await heartbeatsQuery(db, 1, since)

    expect(rows.length).toBe(2)
    // 時系列順: 30日前の集約 → 1日前の生
    expect((rows[0] as Record<string, unknown>).is_hourly).toBe(1)
    expect((rows[1] as Record<string, unknown>).is_hourly).toBe(0)
  })

  it('since より古いデータは返さない', async () => {
    const now = Date.now()
    await db.run(
      'INSERT INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 95 * DAY, 100, 60, 60]  // 95日前（since=90日前より古い）
    )
    await db.run(
      'INSERT INTO heartbeats (monitor_id, status, ping_ms, message, time) VALUES (?,?,?,?,?)',
      [1, 1, 50, 'ok', now - 3 * DAY]
    )

    const since = now - 90 * DAY
    const rows = await heartbeatsQuery(db, 1, since)

    // 95日前の集約行は返さない
    expect(rows.length).toBe(1)
    expect((rows[0] as Record<string, unknown>).is_hourly).toBe(0)
  })
})
