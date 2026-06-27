import { describe, it, expect, beforeEach } from 'vitest'
import { UsmDatabase } from '@/db/schema'
import { pruneHeartbeats, DEFAULT_MAX_PER_MONITOR } from '@/db/cleanup'

const DAY = 24 * 60 * 60 * 1000

describe('pruneHeartbeats', () => {
  let db: UsmDatabase

  beforeEach(async () => {
    db = new UsmDatabase()
    await db.heartbeats.clear()
    await db.monitors.clear()
    await db.monitors.add({ name: 'test', type: 'http', url: 'https://x.com', hash_mode: 'path', interval_sec: 60, active: true })
  })

  it('90日より古いレコードを削除する', async () => {
    const now = Date.now()
    await db.heartbeats.bulkAdd([
      { monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: now - 91 * DAY },
      { monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: now - 89 * DAY },
    ])
    await pruneHeartbeats(db, DEFAULT_MAX_PER_MONITOR, now)
    expect(await db.heartbeats.count()).toBe(1)
  })

  it('90日ちょうどのレコードは残す', async () => {
    const now = Date.now()
    await db.heartbeats.add({ monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: now - 90 * DAY })
    await pruneHeartbeats(db, DEFAULT_MAX_PER_MONITOR, now)
    expect(await db.heartbeats.count()).toBe(1)
  })

  it('モニターあたり10件上限テスト（実運用は100,000件）', async () => {
    const now = Date.now()
    const entries = Array.from({ length: 15 }, (_, i) => ({
      monitor_id: 1,
      status: 1 as const,
      ping_ms: 100,
      message: 'ok',
      time: now - (15 - i) * 1000,
    }))
    await db.heartbeats.bulkAdd(entries)
    await pruneHeartbeats(db, 10, now)
    const remaining = await db.heartbeats.where('monitor_id').equals(1).count()
    expect(remaining).toBeLessThanOrEqual(10)
  })

  it('上限未満のレコードは削除されない', async () => {
    const now = Date.now()
    await db.heartbeats.bulkAdd([
      { monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: now - 1000 },
      { monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: now - 2000 },
    ])
    await pruneHeartbeats(db, 100, now)
    expect(await db.heartbeats.count()).toBe(2)
  })

  it('複数モニターが混在しても互いに影響しない', async () => {
    await db.monitors.add({ name: 'test2', type: 'http', url: 'https://y.com', hash_mode: 'path', interval_sec: 60, active: true })
    const now = Date.now()
    await db.heartbeats.bulkAdd([
      { monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: now - 1000 },
      { monitor_id: 2, status: 1, ping_ms: 100, message: 'ok', time: now - 2000 },
    ])
    await pruneHeartbeats(db, 100, now)
    expect(await db.heartbeats.where('monitor_id').equals(1).count()).toBe(1)
    expect(await db.heartbeats.where('monitor_id').equals(2).count()).toBe(1)
  })
})
