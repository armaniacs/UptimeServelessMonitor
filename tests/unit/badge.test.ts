import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { Monitor, Heartbeat } from '@/shared/types'
import { mockHeartbeatsRecent } from '../helpers/mock-sqlite'

const monitors: Monitor[] = []
const heartbeats: Heartbeat[] = []

vi.mock('@/db/sqlite-client', () => ({
  sqliteClient: {
    monitorsGetAll: () => Promise.resolve(monitors),
    heartbeatsRecent: (monitorId: number, _limit: number) =>
      Promise.resolve(mockHeartbeatsRecent(heartbeats, monitorId, 1)),
    heartbeatsLatestAll: () => {
      // Match production: latest heartbeat is the one with the highest id.
      const latest = new Map<number, Heartbeat>()
      for (const h of heartbeats) {
        const existing = latest.get(h.monitor_id)
        if (!existing || (h.id ?? 0) > (existing.id ?? 0)) {
          latest.set(h.monitor_id, h)
        }
      }
      return Promise.resolve(Array.from(latest.values()))
    },
  },
}))

describe('updateBadge', () => {
  let setBadgeTextCalls: Array<{ text: string }> = []
  let setBadgeBackgroundColorCalls: Array<{ color: string }> = []

  beforeEach(async () => {
    vi.resetModules()
    monitors.length = 0
    heartbeats.length = 0
    setBadgeTextCalls = []
    setBadgeBackgroundColorCalls = []

    ;(globalThis as any).chrome = {
      action: {
        setBadgeText: vi.fn((opts: { text: string }) => {
          setBadgeTextCalls.push(opts)
        }),
        setBadgeBackgroundColor: vi.fn((opts: { color: string }) => {
          setBadgeBackgroundColorCalls.push(opts)
        }),
      },
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('アクティブなモニターがない場合はバッジを消す', async () => {
    const { updateBadge } = await import('@/background/badge')
    await updateBadge()
    expect(setBadgeTextCalls).toContainEqual({ text: '' })
  })

  it('全て UP の場合はバッジを消す', async () => {
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })
    heartbeats.push({ id: 1, monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: Date.now() })

    const { updateBadge } = await import('@/background/badge')
    await updateBadge()
    expect(setBadgeTextCalls).toContainEqual({ text: '' })
  })

  it('DOWN モニター数をバッジに表示する', async () => {
    monitors.push(
      { id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true },
      { id: 2, name: 'B', type: 'http', url: 'https://b.com', hash_mode: 'path', interval_sec: 60, active: true },
    )
    heartbeats.push(
      { id: 1, monitor_id: 1, status: 0, ping_ms: 0, message: 'down', time: Date.now() },
      { id: 2, monitor_id: 2, status: 1, ping_ms: 100, message: 'ok', time: Date.now() },
    )

    const { updateBadge } = await import('@/background/badge')
    await updateBadge()
    expect(setBadgeTextCalls).toContainEqual({ text: '1' })
    expect(setBadgeBackgroundColorCalls).toContainEqual({ color: '#ef4444' })
  })

  it('DOWN 数が 99 を超える場合は 99+ を表示する', async () => {
    monitors.push(
      ...Array.from({ length: 101 }, (_, i) => ({
        id: i + 1,
        name: `M${i + 1}`,
        type: 'http' as const,
        url: `https://m${i + 1}.com`,
        hash_mode: 'path' as const,
        interval_sec: 60,
        active: true,
      }))
    )
    for (let i = 0; i < 101; i++) {
      heartbeats.push({ id: i + 1, monitor_id: i + 1, status: 0, ping_ms: 0, message: 'down', time: Date.now() })
    }

    const { updateBadge } = await import('@/background/badge')
    await updateBadge()
    expect(setBadgeTextCalls).toContainEqual({ text: '99+' })
  })

  it('非アクティブなモニターは DOWN カウントに含めない', async () => {
    monitors.push(
      { id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: false },
      { id: 2, name: 'B', type: 'http', url: 'https://b.com', hash_mode: 'path', interval_sec: 60, active: true },
    )
    heartbeats.push(
      { id: 1, monitor_id: 1, status: 0, ping_ms: 0, message: 'down', time: Date.now() },
      { id: 2, monitor_id: 2, status: 1, ping_ms: 100, message: 'ok', time: Date.now() },
    )

    const { updateBadge } = await import('@/background/badge')
    await updateBadge()
    expect(setBadgeTextCalls).toContainEqual({ text: '' })
  })

  it('chrome.action がない環境では何もしない', async () => {
    ;(globalThis as any).chrome = {}

    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    const { updateBadge } = await import('@/background/badge')
    await expect(updateBadge()).resolves.toBeUndefined()
  })
})
