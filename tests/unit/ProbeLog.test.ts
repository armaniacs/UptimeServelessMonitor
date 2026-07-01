import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import ProbeLog from '@/dashboard/components/ProbeLog.vue'
import type { Heartbeat } from '@/shared/types'

vi.mock('@/shared/settings', () => ({
  getSettings: vi.fn(() => Promise.resolve({
    doh_provider: '', doh_enabled: true, notify_re_alert_minutes: 0,
    notify_on_recovery: true, retention_mode: 'extended', chart_line_width: 3,
  })),
}))

describe('ProbeLog', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('lineWidth prop を ResponseTimeChart に渡す', async () => {
    const heartbeats: Heartbeat[] = [
      { id: 1, monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: Date.now() },
    ]
    const wrapper = mount(ProbeLog, {
      props: { heartbeats, monitorName: 'Test', monitorType: 'http', lineWidth: 5 },
      shallow: true,
    })
    await flushPromises()
    const chart = wrapper.findComponent({ name: 'ResponseTimeChart' })
    expect(chart.exists()).toBe(true)
    expect(chart.props('lineWidth')).toBe(5)
    wrapper.unmount()
  })

  it('lineWidth prop が未指定の場合は ResponseTimeChart に undefined を渡す', async () => {
    const heartbeats: Heartbeat[] = [
      { id: 1, monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: Date.now() },
    ]
    const wrapper = mount(ProbeLog, {
      props: { heartbeats, monitorName: 'Test', monitorType: 'http' },
      shallow: true,
    })
    await flushPromises()
    const chart = wrapper.findComponent({ name: 'ResponseTimeChart' })
    expect(chart.exists()).toBe(true)
    expect(chart.props('lineWidth')).toBeUndefined()
    wrapper.unmount()
  })
})
