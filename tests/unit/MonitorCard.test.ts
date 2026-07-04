import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import MonitorCard from '@/dashboard/components/MonitorCard.vue'
import type { Monitor, Heartbeat } from '@/shared/types'

const heartbeats: Heartbeat[] = []

vi.mock('@/db/sqlite-client', () => ({
  sqliteClient: {
    heartbeatsQuery: () => Promise.resolve([...heartbeats]),
  },
}))

vi.mock('@/shared/settings', () => ({
  getSettings: vi.fn(() => Promise.resolve({
    doh_provider: '', doh_enabled: true, notify_re_alert_minutes: 0,
    notify_on_recovery: true, retention_mode: 'extended',
  })),
}))

function makeMonitor(overrides: Partial<Monitor> = {}): Monitor {
  return {
    id: 1, name: 'Test Monitor', type: 'http', url: 'https://test.com',
    hash_mode: 'path', interval_sec: 60, active: true, ...overrides,
  }
}

describe('MonitorCard', () => {
  beforeEach(() => { heartbeats.length = 0 })

  afterEach(() => { vi.restoreAllMocks() })

  it('モニター名とURLを表示する', async () => {
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor({ name: 'My API', url: 'https://api.example.com' }) },
      shallow: true,
    })
    await flushPromises()
    expect(wrapper.text()).toContain('My API')
    expect(wrapper.text()).toContain('https://api.example.com')
  })

  it('push タイプでは URL を非表示にする', async () => {
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor({ type: 'push', url: '' }) },
      shallow: true,
    })
    await flushPromises()
    expect(wrapper.find('p').exists()).toBe(false)
  })

  it('モニタータイプをバッジ表示する', async () => {
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor({ type: 'dns' }) },
      shallow: true,
    })
    await flushPromises()
    // CSS uppercase で視覚的に大文字になるが、DOM テキストは小文字
    expect(wrapper.text()).toContain('dns')
  })

  it('tags を表示する', async () => {
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor({ tags: ['prod', 'api'] }) },
      shallow: true,
    })
    await flushPromises()
    expect(wrapper.text()).toContain('prod')
    expect(wrapper.text()).toContain('api')
  })

  it('選択されている場合は ring スタイルを適用する', async () => {
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor(), selected: true },
      shallow: true,
    })
    await flushPromises()
    expect(wrapper.find('.ring-1').exists()).toBe(true)
  })

  it('メンテナンス中アイコンを表示する', async () => {
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor(), inMaintenance: true },
      shallow: true,
    })
    await flushPromises()
    expect(wrapper.text()).toContain('🔧')
  })

  it('クリックで select イベントを発行する', async () => {
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor({ id: 42 }) },
      shallow: true,
    })
    await flushPromises()
    await wrapper.find('.cursor-pointer').trigger('click')
    expect(wrapper.emitted('select')?.[0]).toEqual([42])
  })

  it('トグルで toggle イベントを発行する', async () => {
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor({ id: 7, active: true }) },
      shallow: true,
    })
    await flushPromises()
    const checkbox = wrapper.find('input[type="checkbox"]')
    await checkbox.setValue(false)
    expect(wrapper.emitted('toggle')?.[0]).toEqual([7, false])
  })

  it('削除ボタンで delete イベントを発行する', async () => {
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor({ id: 3 }) },
      shallow: true,
    })
    await flushPromises()
    await wrapper.find('button[title="削除"]').trigger('click')
    expect(wrapper.emitted('delete')?.[0]).toEqual([3])
  })

  it('編集ボタンで edit イベントを発行する', async () => {
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor({ id: 5 }) },
      shallow: true,
    })
    await flushPromises()
    await wrapper.find('button[title="編集"]').trigger('click')
    expect(wrapper.emitted('edit')?.[0]).toEqual([5])
  })

  it('heartbeat がある場合は最新のステータスインジケータを表示する', async () => {
    heartbeats.push({ id: 1, monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: Date.now() })
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor() },
      shallow: true,
    })
    await flushPromises()
    expect(wrapper.find('.bg-green-500').exists()).toBe(true)
  })

  it('heartbeat が DOWN の場合は赤いインジケータを表示する', async () => {
    heartbeats.push({ id: 1, monitor_id: 1, status: 0, ping_ms: 0, message: 'down', time: Date.now() })
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor() },
      shallow: true,
    })
    await flushPromises()
    expect(wrapper.find('.bg-red-500').exists()).toBe(true)
  })

  it('heartbeat がない場合はグレーのインジケータを表示する', async () => {
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor() },
      shallow: true,
    })
    await flushPromises()
    expect(wrapper.find('.bg-gray-600').exists()).toBe(true)
  })

  it('lineWidth prop を ResponseTimeChart に渡す', async () => {
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor(), lineWidth: 5 },
      shallow: true,
    })
    await flushPromises()
    const chart = wrapper.findComponent({ name: 'ResponseTimeChart' })
    expect(chart.exists()).toBe(true)
    expect(chart.props('lineWidth')).toBe(5)
    wrapper.unmount()
  })

  it('PBI-28: モニター名をクリックすると edit イベントが発火する', async () => {
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor({ id: 42 }) },
      shallow: true,
    })
    await flushPromises()
    await wrapper.find('h3').trigger('click')
    expect(wrapper.emitted('edit')?.[0]).toEqual([42])
    wrapper.unmount()
  })

  it('PBI-28: モニターURLをクリックすると edit イベントが発火する', async () => {
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor({ id: 7, url: 'https://example.com' }) },
      shallow: true,
    })
    await flushPromises()
    await wrapper.find('p').trigger('click')
    expect(wrapper.emitted('edit')?.[0]).toEqual([7])
    wrapper.unmount()
  })

  it('PBI-28: カード背景クリックでは select イベントが発火する（edit ではない）', async () => {
    const wrapper = mount(MonitorCard, {
      props: { monitor: makeMonitor({ id: 99 }) },
      shallow: true,
    })
    await flushPromises()
    await wrapper.find('.cursor-pointer').trigger('click')
    expect(wrapper.emitted('select')?.[0]).toEqual([99])
    expect(wrapper.emitted('edit')).toBeUndefined()
    wrapper.unmount()
  })
})
