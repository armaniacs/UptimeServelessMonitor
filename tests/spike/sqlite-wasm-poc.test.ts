/**
 * SQLite Wasm PoC テスト（jsdom 環境）
 *
 * jsdom は OPFS を実装していないため、ここでは:
 * - @sqlite.org/sqlite-wasm がインポート可能か
 * - in-memory モード（ファイル名なし or ":memory:"）で CRUD が動くか
 * を検証する。
 *
 * 実際の OPFS 動作確認は Chrome 拡張を手動ロードして DevTools から実施する:
 *   chrome.runtime.sendMessage({ type: 'spike-sqlite' }, console.log)
 */

import { describe, it, expect, beforeAll } from 'vitest'
import init, { type Database } from '@sqlite.org/sqlite-wasm'

let db: Database

beforeAll(async () => {
  // in-memory DB で初期化（OPFS 不要）
  const sqlite3 = await init()
  db = new sqlite3.oo1.DB(':memory:')
  db.exec(`
    CREATE TABLE heartbeats (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      monitor_id INTEGER NOT NULL,
      status     INTEGER NOT NULL,
      ping_ms    INTEGER NOT NULL,
      message    TEXT    NOT NULL,
      time       INTEGER NOT NULL
    );
    CREATE INDEX idx_hb_monitor_time ON heartbeats (monitor_id, time);
  `)
}, 30_000)

describe('SQLite Wasm in-memory', () => {
  it('パッケージが正常にロードできる', () => {
    expect(db).toBeTruthy()
  })

  it('heartbeats へ INSERT・SELECT できる', () => {
    const now = Date.now()
    db.exec({
      sql: 'INSERT INTO heartbeats (monitor_id, status, ping_ms, message, time) VALUES (?,?,?,?,?)',
      bind: [1, 1, 42, '200', now],
    })
    const rows: number[][] = []
    db.exec({
      sql: 'SELECT id, monitor_id, status, ping_ms FROM heartbeats WHERE monitor_id = ?',
      bind: [1],
      rowMode: 'array',
      callback: (row: number[]) => rows.push(row),
    })
    expect(rows).toHaveLength(1)
    expect(rows[0][1]).toBe(1)   // monitor_id
    expect(rows[0][2]).toBe(1)   // status
    expect(rows[0][3]).toBe(42)  // ping_ms
  })

  it('10,000件 INSERT が 3 秒以内に完了する', () => {
    const N = 10_000
    const now = Date.now()
    const t0 = performance.now()
    db.exec('BEGIN')
    for (let i = 0; i < N; i++) {
      db.exec({
        sql: 'INSERT INTO heartbeats (monitor_id, status, ping_ms, message, time) VALUES (?,?,?,?,?)',
        bind: [2, 1, i % 200, 'ok', now - i * 60_000],
      })
    }
    db.exec('COMMIT')
    const ms = Math.round(performance.now() - t0)
    console.log(`[bench] INSERT ${N} rows: ${ms}ms`)
    expect(ms).toBeLessThan(3_000)
  })

  it('10,000件から monitor_id + time 範囲クエリが 500ms 以内', () => {
    const since = Date.now() - 7 * 24 * 60 * 60 * 1000
    const t0 = performance.now()
    let rowCount = 0
    db.exec({
      sql: 'SELECT id, ping_ms FROM heartbeats WHERE monitor_id = ? AND time >= ? ORDER BY time DESC',
      bind: [2, since],
      callback: () => { rowCount++ },
    })
    const ms = Math.round(performance.now() - t0)
    console.log(`[bench] SELECT rows:${rowCount} time:${ms}ms`)
    expect(ms).toBeLessThan(500)
  })

  it('pruneHeartbeats 相当の DELETE が動作する', () => {
    const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000
    db.exec({ sql: 'DELETE FROM heartbeats WHERE time < ?', bind: [cutoff] })
    // cutoff より古いレコードがないことを確認
    const rows: number[][] = []
    db.exec({
      sql: 'SELECT count(*) FROM heartbeats WHERE time < ?',
      bind: [cutoff],
      rowMode: 'array',
      callback: (row: number[]) => rows.push(row),
    })
    expect(rows[0][0]).toBe(0)
  })
})
