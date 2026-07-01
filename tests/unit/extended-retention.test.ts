/**
 * PBI-26: 拡張保持モード（heartbeats_daily / heartbeats_weekly）テスト
 *
 * Validates:
 * - extended モード: 90日超の hourly → daily 集約
 * - extended モード: 15ヶ月超の daily → weekly 集約
 * - compact モード: daily/weekly に触れない（既存動作維持）
 * - 冪等性（重複実行で行数が増えない）
 * - heartbeatsQuery が 4テーブルを透過的にマージする（extended）
 * - heartbeatsQuery が 2テーブルのまま動く（compact）
 */

import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import { initSQLite, useMemoryStorage } from '@subframe7536/sqlite-wasm'
import { resolve } from 'path'
import { pathToFileURL } from 'url'

const WASM_URL = pathToFileURL(resolve('node_modules/@subframe7536/sqlite-wasm/dist/wa-sqlite.wasm')).href

const HOUR  = 60 * 60 * 1000
const DAY   = 24 * HOUR
const WEEK  = 7 * DAY
const ROLLUP_DAYS    = 7
const HOURLY_DAYS    = 90
const DAILY_MONTHS   = 15
const DAILY_MS       = DAILY_MONTHS * 30 * DAY

type RetentionMode = 'compact' | 'extended'
type SQLiteDB = Awaited<ReturnType<typeof initSQLite>>

// ── スキーマ ─────────────────────────────────────────────

async function setupSchema(db: SQLiteDB) {
  await db.run(`CREATE TABLE IF NOT EXISTS heartbeats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    monitor_id INTEGER NOT NULL, status INTEGER NOT NULL,
    ping_ms INTEGER NOT NULL, message TEXT NOT NULL, time INTEGER NOT NULL
  )`)
  await db.run(`CREATE INDEX IF NOT EXISTS idx_hb_mt ON heartbeats (monitor_id, time)`)

  await db.run(`CREATE TABLE IF NOT EXISTS heartbeats_hourly (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    monitor_id INTEGER NOT NULL, hour INTEGER NOT NULL,
    avg_ping_ms REAL NOT NULL, up_count INTEGER NOT NULL, total_count INTEGER NOT NULL,
    UNIQUE (monitor_id, hour)
  )`)
  await db.run(`CREATE INDEX IF NOT EXISTS idx_hh_mh ON heartbeats_hourly (monitor_id, hour)`)

  await db.run(`CREATE TABLE IF NOT EXISTS heartbeats_daily (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    monitor_id INTEGER NOT NULL, day INTEGER NOT NULL,
    avg_ping_ms REAL NOT NULL, up_count INTEGER NOT NULL, total_count INTEGER NOT NULL,
    UNIQUE (monitor_id, day)
  )`)
  await db.run(`CREATE INDEX IF NOT EXISTS idx_hd_md ON heartbeats_daily (monitor_id, day)`)

  await db.run(`CREATE TABLE IF NOT EXISTS heartbeats_weekly (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    monitor_id INTEGER NOT NULL, week INTEGER NOT NULL,
    avg_ping_ms REAL NOT NULL, up_count INTEGER NOT NULL, total_count INTEGER NOT NULL,
    UNIQUE (monitor_id, week)
  )`)
  await db.run(`CREATE INDEX IF NOT EXISTS idx_hw_mw ON heartbeats_weekly (monitor_id, week)`)
}

// ── 集約ジョブ（テスト対象ロジック） ──────────────────────

async function rollup(db: SQLiteDB, now: number, mode: RetentionMode): Promise<void> {
  const cutoff7d  = now - ROLLUP_DAYS * DAY
  const cutoff90d = now - HOURLY_DAYS * DAY
  const cutoff15m = now - DAILY_MS

  // PBI-25 からの既存 Step1-2: 生データ → hourly
  await db.run(`
    INSERT OR IGNORE INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count)
    SELECT monitor_id, (time / ${HOUR}) * ${HOUR} AS hour,
      AVG(ping_ms), SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END), COUNT(*)
    FROM heartbeats WHERE time < ?
    GROUP BY monitor_id, hour
  `, [cutoff7d])
  await db.run('DELETE FROM heartbeats WHERE time < ?', [cutoff7d])

  if (mode === 'extended') {
    // Step3: hourly → daily（90日超）
    await db.run(`
      INSERT OR IGNORE INTO heartbeats_daily (monitor_id, day, avg_ping_ms, up_count, total_count)
      SELECT monitor_id, (hour / ${DAY}) * ${DAY} AS day,
        AVG(avg_ping_ms), SUM(up_count), SUM(total_count)
      FROM heartbeats_hourly WHERE hour < ?
      GROUP BY monitor_id, day
    `, [cutoff90d])
    await db.run('DELETE FROM heartbeats_hourly WHERE hour < ?', [cutoff90d])

    // Step4: daily → weekly（15ヶ月超）
    await db.run(`
      INSERT OR IGNORE INTO heartbeats_weekly (monitor_id, week, avg_ping_ms, up_count, total_count)
      SELECT monitor_id, (day / ${WEEK}) * ${WEEK} AS week,
        AVG(avg_ping_ms), SUM(up_count), SUM(total_count)
      FROM heartbeats_daily WHERE day < ?
      GROUP BY monitor_id, week
    `, [cutoff15m])
    await db.run('DELETE FROM heartbeats_daily WHERE day < ?', [cutoff15m])

  } else {
    // compact: hourly を 90日で削除（daily/weekly に触れない）
    await db.run('DELETE FROM heartbeats_hourly WHERE hour < ?', [cutoff90d])
  }
}

// ── UNION クエリ（テスト対象ロジック） ───────────────────

type Row = Record<string, unknown>

async function heartbeatsQuery(db: SQLiteDB, monitorId: number, since: number, mode: RetentionMode): Promise<Row[]> {
  const raw = await db.run(
    'SELECT id, monitor_id, status, ping_ms, message, time, 0 AS is_hourly FROM heartbeats WHERE monitor_id = ? AND time >= ? ORDER BY time ASC',
    [monitorId, since]
  ) as Row[]

  const hourly = await db.run(
    `SELECT id, monitor_id, CASE WHEN up_count = total_count THEN 1 ELSE 0 END AS status,
       CAST(avg_ping_ms AS INTEGER) AS ping_ms, 'hourly' AS message, hour AS time, 1 AS is_hourly
     FROM heartbeats_hourly WHERE monitor_id = ? AND hour >= ? ORDER BY hour ASC`,
    [monitorId, since]
  ) as Row[]

  if (mode === 'compact') {
    return [...hourly, ...raw].sort((a, b) => (a.time as number) - (b.time as number))
  }

  const daily = await db.run(
    `SELECT id, monitor_id, CASE WHEN up_count = total_count THEN 1 ELSE 0 END AS status,
       CAST(avg_ping_ms AS INTEGER) AS ping_ms, 'daily' AS message, day AS time, 2 AS is_hourly
     FROM heartbeats_daily WHERE monitor_id = ? AND day >= ? ORDER BY day ASC`,
    [monitorId, since]
  ) as Row[]

  const weekly = await db.run(
    `SELECT id, monitor_id, CASE WHEN up_count = total_count THEN 1 ELSE 0 END AS status,
       CAST(avg_ping_ms AS INTEGER) AS ping_ms, 'weekly' AS message, week AS time, 3 AS is_hourly
     FROM heartbeats_weekly WHERE monitor_id = ? AND week >= ? ORDER BY week ASC`,
    [monitorId, since]
  ) as Row[]

  return [...weekly, ...daily, ...hourly, ...raw].sort((a, b) => (a.time as number) - (b.time as number))
}

// ── カウンタヘルパー ─────────────────────────────────────

function makeCounters(db: SQLiteDB) {
  const count = async (table: string, col: string, monitorId?: number) => {
    const rows = monitorId != null
      ? await db.run(`SELECT COUNT(*) as n FROM ${table} WHERE monitor_id = ?`, [monitorId])
      : await db.run(`SELECT COUNT(*) as n FROM ${table}`)
    return ((rows as Row[])[0].n as number)
  }
  return {
    countHourly: (m?: number) => count('heartbeats_hourly', 'hour', m),
    countDaily:  (m?: number) => count('heartbeats_daily',  'day',  m),
    countWeekly: (m?: number) => count('heartbeats_weekly', 'week', m),
  }
}

// ─────────────────────────────────────────────────────────
// テスト
// ─────────────────────────────────────────────────────────

describe('rollup — extended モード', () => {
  let db: SQLiteDB
  let countHourly: (m?: number) => Promise<number>
  let countDaily:  (m?: number) => Promise<number>
  let countWeekly: (m?: number) => Promise<number>

  beforeAll(async () => {
    db = await initSQLite(useMemoryStorage({ url: WASM_URL }))
    await setupSchema(db)
    ;({ countHourly, countDaily, countWeekly } = makeCounters(db))
  }, 30_000)

  beforeEach(async () => {
    await db.run('DELETE FROM heartbeats')
    await db.run('DELETE FROM heartbeats_hourly')
    await db.run('DELETE FROM heartbeats_daily')
    await db.run('DELETE FROM heartbeats_weekly')
  })

  it('90日超の hourly 行が daily に集約される', async () => {
    const now = Date.now()
    // 91日前の hourly 行を直接挿入
    await db.run(
      'INSERT INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 91 * DAY, 120, 55, 60]
    )

    await rollup(db, now, 'extended')

    expect(await countDaily(1)).toBe(1)
    expect(await countHourly(1)).toBe(0)
  })

  it('90日以内の hourly 行は daily に集約されない', async () => {
    const now = Date.now()
    await db.run(
      'INSERT INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 30 * DAY, 100, 60, 60]
    )

    await rollup(db, now, 'extended')

    expect(await countHourly(1)).toBe(1)
    expect(await countDaily(1)).toBe(0)
  })

  it('15ヶ月超の daily 行が weekly に集約される', async () => {
    const now = Date.now()
    const cutoff15m = now - DAILY_MS
    // 15ヶ月超の daily 行を挿入（同じ週に2日分）
    // 2週間分古くなるよう安全マージンを持って配置（曜日依存を排除）
    const weekBase = Math.floor((cutoff15m - 3 * DAY) / WEEK) * WEEK - WEEK
    await db.run(
      'INSERT INTO heartbeats_daily (monitor_id, day, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, weekBase + DAY, 100, 22, 24]
    )
    await db.run(
      'INSERT INTO heartbeats_daily (monitor_id, day, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, weekBase + 2 * DAY, 200, 22, 24]
    )

    await rollup(db, now, 'extended')

    expect(await countWeekly(1)).toBe(1)
    expect(await countDaily(1)).toBe(0)
    // weekly の集計値確認
    const rows = await db.run('SELECT up_count, total_count FROM heartbeats_weekly WHERE monitor_id = 1') as Row[]
    expect(rows[0].total_count).toBe(48)
    expect(rows[0].up_count).toBe(44)
  })

  it('15ヶ月以内の daily 行は weekly に集約されない', async () => {
    const now = Date.now()
    await db.run(
      'INSERT INTO heartbeats_daily (monitor_id, day, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 30 * DAY, 100, 60, 60]
    )

    await rollup(db, now, 'extended')

    expect(await countDaily(1)).toBe(1)
    expect(await countWeekly(1)).toBe(0)
  })

  it('冪等性: 重複実行しても daily/weekly の件数が増えない', async () => {
    const now = Date.now()
    await db.run(
      'INSERT INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 91 * DAY, 100, 60, 60]
    )

    await rollup(db, now, 'extended')
    const d1 = await countDaily(1)
    await rollup(db, now, 'extended')
    const d2 = await countDaily(1)

    expect(d2).toBe(d1)
  })

  it('複数 monitor_id を独立して集約する', async () => {
    const now = Date.now()
    for (const mid of [1, 2]) {
      await db.run(
        'INSERT INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
        [mid, now - 91 * DAY, 100, 60, 60]
      )
    }
    // monitor 3 は 30日前（集約対象外）
    await db.run(
      'INSERT INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [3, now - 30 * DAY, 100, 60, 60]
    )

    await rollup(db, now, 'extended')

    expect(await countDaily(1)).toBe(1)
    expect(await countDaily(2)).toBe(1)
    expect(await countDaily(3)).toBe(0)
    expect(await countHourly(3)).toBe(1)
  })
})

describe('rollup — compact モード', () => {
  let db: SQLiteDB
  let countHourly: (m?: number) => Promise<number>
  let countDaily:  (m?: number) => Promise<number>
  let countWeekly: (m?: number) => Promise<number>

  beforeAll(async () => {
    db = await initSQLite(useMemoryStorage({ url: WASM_URL }))
    await setupSchema(db)
    ;({ countHourly, countDaily, countWeekly } = makeCounters(db))
  }, 30_000)

  beforeEach(async () => {
    await db.run('DELETE FROM heartbeats')
    await db.run('DELETE FROM heartbeats_hourly')
    await db.run('DELETE FROM heartbeats_daily')
    await db.run('DELETE FROM heartbeats_weekly')
  })

  it('90日超の hourly 行が削除され daily には書き込まれない', async () => {
    const now = Date.now()
    await db.run(
      'INSERT INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 91 * DAY, 100, 60, 60]
    )

    await rollup(db, now, 'compact')

    expect(await countHourly(1)).toBe(0)
    expect(await countDaily(1)).toBe(0)
    expect(await countWeekly(1)).toBe(0)
  })

  it('既存の daily/weekly データには触れない', async () => {
    const now = Date.now()
    // 事前に daily/weekly データを挿入（コンパクトモードは触らないはず）
    await db.run(
      'INSERT INTO heartbeats_daily (monitor_id, day, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 30 * DAY, 100, 60, 60]
    )
    await db.run(
      'INSERT INTO heartbeats_weekly (monitor_id, week, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 7 * DAY, 100, 60, 60]
    )

    await rollup(db, now, 'compact')

    expect(await countDaily(1)).toBe(1)
    expect(await countWeekly(1)).toBe(1)
  })
})

describe('heartbeatsQuery UNION — extended モード', () => {
  let db: SQLiteDB

  beforeAll(async () => {
    db = await initSQLite(useMemoryStorage({ url: WASM_URL }))
    await setupSchema(db)
  }, 30_000)

  beforeEach(async () => {
    await db.run('DELETE FROM heartbeats')
    await db.run('DELETE FROM heartbeats_hourly')
    await db.run('DELETE FROM heartbeats_daily')
    await db.run('DELETE FROM heartbeats_weekly')
  })

  it('4テーブルを時系列でマージして返す', async () => {
    const now = Date.now()

    // weekly: 14ヶ月前
    await db.run('INSERT INTO heartbeats_weekly (monitor_id, week, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 14 * 30 * DAY, 150, 6, 7])
    // daily: 6ヶ月前
    await db.run('INSERT INTO heartbeats_daily (monitor_id, day, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 6 * 30 * DAY, 120, 23, 24])
    // hourly: 30日前
    await db.run('INSERT INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 30 * DAY, 100, 59, 60])
    // raw: 1日前
    await db.run('INSERT INTO heartbeats (monitor_id, status, ping_ms, message, time) VALUES (?,?,?,?,?)',
      [1, 1, 80, 'ok', now - DAY])

    const rows = await heartbeatsQuery(db, 1, now - 15 * 30 * DAY, 'extended')

    expect(rows.length).toBe(4)
    // 時系列昇順
    expect(rows[0].is_hourly).toBe(3) // weekly
    expect(rows[1].is_hourly).toBe(2) // daily
    expect(rows[2].is_hourly).toBe(1) // hourly
    expect(rows[3].is_hourly).toBe(0) // raw
  })

  it('since より古い行は返さない', async () => {
    const now = Date.now()
    await db.run('INSERT INTO heartbeats_weekly (monitor_id, week, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 20 * 30 * DAY, 100, 60, 60]) // since=15ヶ月前より古い
    await db.run('INSERT INTO heartbeats_daily (monitor_id, day, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 3 * 30 * DAY, 100, 60, 60])

    const rows = await heartbeatsQuery(db, 1, now - 15 * 30 * DAY, 'extended')

    expect(rows.length).toBe(1)
    expect(rows[0].is_hourly).toBe(2) // daily のみ
  })
})

describe('heartbeatsQuery UNION — compact モード', () => {
  let db: SQLiteDB

  beforeAll(async () => {
    db = await initSQLite(useMemoryStorage({ url: WASM_URL }))
    await setupSchema(db)
  }, 30_000)

  beforeEach(async () => {
    await db.run('DELETE FROM heartbeats')
    await db.run('DELETE FROM heartbeats_hourly')
    await db.run('DELETE FROM heartbeats_daily')
    await db.run('DELETE FROM heartbeats_weekly')
  })

  it('compact モードでは 2テーブル（raw + hourly）のみマージ', async () => {
    const now = Date.now()
    await db.run('INSERT INTO heartbeats_daily (monitor_id, day, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 3 * 30 * DAY, 100, 60, 60])
    await db.run('INSERT INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count) VALUES (?,?,?,?,?)',
      [1, now - 30 * DAY, 100, 60, 60])
    await db.run('INSERT INTO heartbeats (monitor_id, status, ping_ms, message, time) VALUES (?,?,?,?,?)',
      [1, 1, 80, 'ok', now - DAY])

    const rows = await heartbeatsQuery(db, 1, now - 6 * 30 * DAY, 'compact')

    // daily は返さない
    expect(rows.length).toBe(2)
    expect(rows.every(r => (r.is_hourly as number) <= 1)).toBe(true)
  })
})
