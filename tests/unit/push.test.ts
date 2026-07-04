import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { Monitor, Heartbeat, AppSettings } from '@/shared/types'
import { DEFAULT_SETTINGS } from '@/shared/types'

const VALID_TOKEN = '550e8400-e29b-41d4-a716-446655440000'
const OTHER_TOKEN = '6ba7b810-9dad-11d1-80b4-00c04fd430c8'

// In-memory store for sqliteClient mock
let monitors: Monitor[] = []
let heartbeats: Heartbeat[] = []
let nextMonitorId = 1
let nextHeartbeatId = 1
let rateLimited = false

vi.mock('@/db/sqlite-client', () => ({
  sqliteClient: {
    monitorsGetAll: () => Promise.resolve([...monitors]),
    monitorsGetByPushToken: (token: string) => {
      const found = monitors.find(m => m.push_token === token && m.active && m.id != null)
      return Promise.resolve(found ?? null)
    },
    heartbeatsAdd: (h: Omit<Heartbeat, 'id'>) => {
      const hb = { ...h, id: nextHeartbeatId++ }
      heartbeats.push(hb)
      return Promise.resolve(hb)
    },
    heartbeatsRecent: (monitorId: number, limit: number) => {
      const rows = heartbeats
        .filter(h => h.monitor_id === monitorId)
        .sort((a, b) => b.time - a.time)
        .slice(0, limit)
      return Promise.resolve(rows)
    },
  },
  resetOffscreenReady: () => {},
}))

// badge depends on sqliteClient too — stub it
vi.mock('@/background/badge', () => ({
  updateBadge: () => Promise.resolve(),
}))

vi.mock('@/background/rate-limiter', () => ({
  recordAndCheckRateLimit: vi.fn((token: string) => Promise.resolve(rateLimited)),
  resetRateLimit: () => Promise.resolve(),
}))

async function addPushMonitor(token: string, active = true): Promise<number> {
  const id = nextMonitorId++
  monitors.push({
    id,
    name: 'batch-job',
    url: '',
    hash_mode: 'path',
    interval_sec: 300,
    active,
    type: 'push',
    push_token: token,
  })
  return id
}

describe('handlePushHeartbeat', () => {
  beforeEach(() => {
    vi.resetModules()
    monitors = []
    heartbeats = []
    nextMonitorId = 1
    nextHeartbeatId = 1
    rateLimited = false
  })

  it('正しいトークンでPushを受信すると heartbeat status=1 が記録される', async () => {
    const { handlePushHeartbeat } = await import('@/background/push')
    const id = await addPushMonitor(VALID_TOKEN)

    await handlePushHeartbeat(VALID_TOKEN)

    const hb = heartbeats.find(h => h.monitor_id === id)
    expect(hb?.status).toBe(1)
    expect(hb?.message).toBe('push received')
  })

  it('不正なトークンは無視されて console.warn される', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { handlePushHeartbeat } = await import('@/background/push')
    await addPushMonitor(VALID_TOKEN)

    await handlePushHeartbeat('invalid-token')

    expect(heartbeats).toHaveLength(0)
    expect(warnSpy).toHaveBeenCalledWith('[USM] push rejected')
    warnSpy.mockRestore()
  })

  it('非アクティブなモニターには記録されない', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { handlePushHeartbeat } = await import('@/background/push')
    const id = await addPushMonitor(VALID_TOKEN, false)

    await handlePushHeartbeat(VALID_TOKEN)

    expect(heartbeats.find(h => h.monitor_id === id)).toBeUndefined()
    expect(warnSpy).toHaveBeenCalledWith('[USM] push rejected')
    warnSpy.mockRestore()
  })

  it('レート制限が有効なら heartbeat を記録せず console.warn する', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { recordAndCheckRateLimit } = await import('@/background/rate-limiter')
    const { handlePushHeartbeat } = await import('@/background/push')
    rateLimited = true
    await addPushMonitor(VALID_TOKEN)

    await handlePushHeartbeat(VALID_TOKEN)

    expect(recordAndCheckRateLimit).toHaveBeenCalledWith(VALID_TOKEN)
    expect(heartbeats).toHaveLength(0)
    expect(warnSpy).toHaveBeenCalledWith('[USM] push rejected')
    warnSpy.mockRestore()
  })

  it('ID のないモニターには記録しない', async () => {
    const { handlePushHeartbeat } = await import('@/background/push')
    monitors.push({
      id: undefined,
      name: 'broken',
      url: '',
      hash_mode: 'path',
      interval_sec: 300,
      active: true,
      type: 'push',
      push_token: VALID_TOKEN,
    })

    await handlePushHeartbeat(VALID_TOKEN)

    expect(heartbeats).toHaveLength(0)
  })
})

describe('checkPushTimeout', () => {
  beforeEach(() => {
    vi.resetModules()
    monitors = []
    heartbeats = []
    nextMonitorId = 1
    nextHeartbeatId = 1
    rateLimited = false
  })

  it('タイムアウト超過で heartbeat status=0 が記録される', async () => {
    const { checkPushTimeout } = await import('@/background/push')
    const id = await addPushMonitor(OTHER_TOKEN)
    const now = Date.now()
    heartbeats.push({ id: nextHeartbeatId++, monitor_id: id, status: 1, ping_ms: 0, message: 'push received', time: now - 700_000 })
    const monitor = monitors.find(m => m.id === id)!
    const notify = vi.fn()

    await checkPushTimeout(monitor, DEFAULT_SETTINGS as AppSettings, now, notify)

    const latest = [...heartbeats].sort((a, b) => b.time - a.time)[0]
    expect(latest?.status).toBe(0)
    expect(notify).toHaveBeenCalled()
  })

  it('猶予期内ならDOWNは記録されない', async () => {
    const { checkPushTimeout } = await import('@/background/push')
    const id = await addPushMonitor(OTHER_TOKEN)
    const now = Date.now()
    heartbeats.push({ id: nextHeartbeatId++, monitor_id: id, status: 1, ping_ms: 0, message: 'push received', time: now - 60_000 })
    const monitor = monitors.find(m => m.id === id)!
    const notify = vi.fn()

    await checkPushTimeout(monitor, DEFAULT_SETTINGS as AppSettings, now, notify)

    expect(heartbeats.some(h => h.status === 0)).toBe(false)
    expect(notify).not.toHaveBeenCalled()
  })

  it('既にDOWN記録済みなら重複して通知しない', async () => {
    const { checkPushTimeout } = await import('@/background/push')
    const id = await addPushMonitor(OTHER_TOKEN)
    const now = Date.now()
    heartbeats.push({ id: nextHeartbeatId++, monitor_id: id, status: 0, ping_ms: 0, message: 'push timeout', time: now - 700_000 })
    const monitor = monitors.find(m => m.id === id)!
    const notify = vi.fn()

    await checkPushTimeout(monitor, DEFAULT_SETTINGS as AppSettings, now, notify)

    expect(notify).not.toHaveBeenCalled()
  })

  it('初回Pushがない状態でもDOWNを記録する', async () => {
    const { checkPushTimeout } = await import('@/background/push')
    const id = await addPushMonitor(OTHER_TOKEN)
    const now = Date.now()
    const monitor = monitors.find(m => m.id === id)!
    const notify = vi.fn()

    await checkPushTimeout(monitor, DEFAULT_SETTINGS as AppSettings, now, notify)

    expect(heartbeats.some(h => h.monitor_id === id && h.status === 0)).toBe(true)
    expect(notify).toHaveBeenCalled()
  })
})
