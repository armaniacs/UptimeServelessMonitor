import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import StatusApp from '@/status/App.vue'
import type { Monitor, Heartbeat, AppSettings } from '@/shared/types'
import { createChromeMock } from '../helpers/chrome-mock'

const monitors: Monitor[] = []
const heartbeatsMap = new Map<number, Heartbeat[]>()

vi.mock('@/db/sqlite-client', () => ({
  sqliteClient: {
    monitorsGetAll: () => Promise.resolve([...monitors]),
    heartbeatsQuery: (monitorId: number) => Promise.resolve(heartbeatsMap.get(monitorId) ?? []),
  },
}))

vi.mock('@/shared/settings', () => ({
  getSettings: vi.fn(() => Promise.resolve({
    doh_provider: 'https://cloudflare-dns.com/dns-query',
    doh_enabled: true,
    notify_re_alert_minutes: 0,
    notify_on_recovery: true,
    retention_mode: 'extended',
  } as AppSettings)),
}))

describe('Status App', () => {
  beforeEach(() => {
    monitors.length = 0
    heartbeatsMap.clear()
    vi.useFakeTimers()
    ;(globalThis as any).chrome = createChromeMock()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('アクティブなモニターを表示する', async () => {
    monitors.push({ id: 1, name: 'API', type: 'http', url: 'https://api.example.com', hash_mode: 'path', interval_sec: 60, active: true })
    heartbeatsMap.set(1, [{ id: 1, monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: Date.now() }])

    const wrapper = mount(StatusApp)
    await flushPromises()

    expect(wrapper.text()).toContain('API')
    expect(wrapper.text()).toContain('全システム正常稼働中')
  })

  it('モニターが DOWN の場合は Partial Outage を表示する', async () => {
    monitors.push(
      { id: 1, name: 'API', type: 'http', url: 'https://api.example.com', hash_mode: 'path', interval_sec: 60, active: true },
      { id: 2, name: 'DB', type: 'http', url: 'https://db.example.com', hash_mode: 'path', interval_sec: 60, active: true },
    )
    heartbeatsMap.set(1, [{ id: 1, monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: Date.now() }])
    heartbeatsMap.set(2, [{ id: 2, monitor_id: 2, status: 0, ping_ms: 0, message: 'down', time: Date.now() }])

    const wrapper = mount(StatusApp)
    await flushPromises()

    expect(wrapper.text()).toContain('一部障害発生')
    expect(wrapper.text()).toContain('DOWN')
  })

  it('全て DOWN の場合は Major Outage を表示する', async () => {
    monitors.push({ id: 1, name: 'API', type: 'http', url: 'https://api.example.com', hash_mode: 'path', interval_sec: 60, active: true })
    heartbeatsMap.set(1, [{ id: 1, monitor_id: 1, status: 0, ping_ms: 0, message: 'down', time: Date.now() }])

    const wrapper = mount(StatusApp)
    await flushPromises()

    expect(wrapper.text()).toContain('大規模障害発生')
  })

  it('非アクティブなモニターは表示しない', async () => {
    monitors.push(
      { id: 1, name: 'Active', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true },
      { id: 2, name: 'Inactive', type: 'http', url: 'https://b.com', hash_mode: 'path', interval_sec: 60, active: false },
    )
    heartbeatsMap.set(1, [{ id: 1, monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: Date.now() }])

    const wrapper = mount(StatusApp)
    await flushPromises()

    expect(wrapper.text()).toContain('Active')
    expect(wrapper.text()).not.toContain('Inactive')
  })

  it('30秒ごとに refresh する', async () => {
    monitors.push({ id: 1, name: 'API', type: 'http', url: 'https://api.example.com', hash_mode: 'path', interval_sec: 60, active: true })
    heartbeatsMap.set(1, [{ id: 1, monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: Date.now() }])

    const wrapper = mount(StatusApp)
    await flushPromises()
    expect(wrapper.text()).toContain('API')

    // Add a new monitor after initial mount; it should appear after the next refresh tick
    monitors.push({ id: 2, name: 'DB', type: 'http', url: 'https://db.example.com', hash_mode: 'path', interval_sec: 60, active: true })
    heartbeatsMap.set(2, [{ id: 2, monitor_id: 2, status: 1, ping_ms: 100, message: 'ok', time: Date.now() }])

    await vi.advanceTimersByTimeAsync(30_000)
    await flushPromises()

    expect(wrapper.text()).toContain('DB')
  })
})
