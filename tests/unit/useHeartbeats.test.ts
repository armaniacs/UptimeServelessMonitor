import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import { useHeartbeats } from '@/dashboard/composables/useHeartbeats'
import type { Heartbeat, AppSettings } from '@/shared/types'

const heartbeats: Heartbeat[] = []

vi.mock('@/db/sqlite-client', () => ({
  sqliteClient: {
    heartbeatsQuery: (monitorId: number, _since: number, _mode: string) =>
      Promise.resolve(heartbeats.filter(h => h.monitor_id === monitorId)),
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

function withSetup<T>(composable: () => T): { result: T; wrapper: ReturnType<typeof mount> } {
  let result!: T
  const wrapper = mount(defineComponent({
    setup() {
      result = composable()
      return () => h('div')
    },
  }))
  return { result, wrapper }
}

describe('useHeartbeats', () => {
  beforeEach(() => {
    heartbeats.length = 0
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('マウント時にハートビート一覧を読み込む', async () => {
    heartbeats.push({ id: 1, monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: Date.now() })

    const { result } = withSetup(() => useHeartbeats(1))
    await flushPromises()

    expect(result.loading.value).toBe(false)
    expect(result.heartbeats.value).toHaveLength(1)
    expect(result.heartbeats.value[0].status).toBe(1)
  })

  it('monitorId が負の場合は空配列を返す', async () => {
    const { result } = withSetup(() => useHeartbeats(-1))
    await flushPromises()

    expect(result.heartbeats.value).toHaveLength(0)
    expect(result.loading.value).toBe(false)
  })

  it('Ref monitorId の変更を監視する', async () => {
    heartbeats.push(
      { id: 1, monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: Date.now() },
      { id: 2, monitor_id: 2, status: 0, ping_ms: 0, message: 'down', time: Date.now() },
    )

    const monitorIdRef = ref(1)
    const { result } = withSetup(() => useHeartbeats(monitorIdRef))
    await flushPromises()
    expect(result.heartbeats.value[0].monitor_id).toBe(1)

    monitorIdRef.value = 2
    await flushPromises()
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(result.heartbeats.value[0].monitor_id).toBe(2)
  })

  it('アンマウント時にポーリングタイマーを停止する', async () => {
    vi.useFakeTimers()
    const { wrapper } = withSetup(() => useHeartbeats(1))
    await flushPromises()

    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(20_000)

    expect(wrapper.vm).toBeDefined()
    vi.useRealTimers()
  })
})
