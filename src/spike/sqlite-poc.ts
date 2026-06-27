/**
 * SQLite Wasm PoC for Chrome MV3 Service Worker
 *
 * 調査目的:
 * - OPFS SAH Pool VFS が SW コンテキストで動作するか確認
 * - SharedArrayBuffer なしで OPFS にアクセスできる installOpfsSAHPoolVfs を使用
 * - SW グローバルに DB 接続をキャッシュして再接続コストを計測
 */

import init, { type SAHPoolUtil, type Database } from '@sqlite.org/sqlite-wasm'

// SW には window が存在しない。sqlite-wasm 内部の `window.prompt()` 呼び出しを回避するため
// window.prompt のみをスタブする（globalThis.window 全体の上書きは他ライブラリの誤検知を招くため避ける）
if (typeof globalThis.window === 'undefined') {
  // @ts-expect-error SW workaround: stub only window.prompt used by sqlite-wasm
  globalThis.window = { prompt: () => '' }
}

let _sahPool: SAHPoolUtil | null = null
let _db: Database | null = null

export interface SpikeResult {
  ok: boolean
  mode: string
  message: string
  initMs: number
  insertMs?: number
  selectMs?: number
  rowCount?: number
}

/**
 * SQLite Wasm を OPFS SAH Pool モードで初期化する。
 * SW グローバルにキャッシュするので 2 回目以降は即時返却。
 */
export async function initSqlite(): Promise<{ sahPool: SAHPoolUtil; db: Database }> {
  if (_sahPool && _db) return { sahPool: _sahPool, db: _db }

  const sqlite3 = await init()

  // installOpfsSAHPoolVfs は SharedArrayBuffer 不要。SW でも動作する想定。
  _sahPool = await sqlite3.installOpfsSAHPoolVfs({ initialCapacity: 6 })
  _db = new _sahPool.OpfsSAHPoolDb('/usm-spike.db')

  _db.exec(`
    CREATE TABLE IF NOT EXISTS heartbeats (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      monitor_id INTEGER NOT NULL,
      status   INTEGER NOT NULL,
      ping_ms  INTEGER NOT NULL,
      message  TEXT    NOT NULL,
      time     INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_hb_monitor_time ON heartbeats (monitor_id, time);
  `)

  return { sahPool: _sahPool, db: _db }
}

/**
 * PoC エントリポイント: 初期化 → INSERT 1万件 → SELECT でベンチマーク
 */
export async function runSpike(): Promise<SpikeResult> {
  const t0 = performance.now()
  let db: Database

  try {
    ;({ db } = await initSqlite())
  } catch (err) {
    return {
      ok: false,
      mode: 'opfs-sahpool',
      message: err instanceof Error ? err.message : String(err),
      initMs: Math.round(performance.now() - t0),
    }
  }

  const initMs = Math.round(performance.now() - t0)

  // ---- INSERT ベンチマーク ----
  const N = 10_000
  const t1 = performance.now()
  db.exec('BEGIN')
  const now = Date.now()
  for (let i = 0; i < N; i++) {
    db.exec({
      sql: 'INSERT INTO heartbeats (monitor_id, status, ping_ms, message, time) VALUES (?,?,?,?,?)',
      bind: [1, 1, 42 + i, 'ok', now - i * 60_000],
    })
  }
  db.exec('COMMIT')
  const insertMs = Math.round(performance.now() - t1)

  // ---- SELECT ベンチマーク（直近7日範囲） ----
  const since = now - 7 * 24 * 60 * 60 * 1000
  const t2 = performance.now()
  let rowCount = 0
  db.exec({
    sql: 'SELECT id, ping_ms FROM heartbeats WHERE monitor_id = ? AND time >= ? ORDER BY time DESC',
    bind: [1, since],
    callback: () => { rowCount++ },
  })
  const selectMs = Math.round(performance.now() - t2)

  return {
    ok: true,
    mode: 'opfs-sahpool',
    message: `init:${initMs}ms insert(${N}):${insertMs}ms select:${selectMs}ms rows:${rowCount}`,
    initMs,
    insertMs,
    selectMs,
    rowCount,
  }
}
