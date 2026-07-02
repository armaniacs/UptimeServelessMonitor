import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import MonitorList from '@/dashboard/components/MonitorList.vue'
import type { Monitor, Heartbeat, Maintenance } from '@/shared/types'
import { createChromeMock } from '../helpers/chrome-mock'

const monitors: Monitor[] = []
const heartbeats: Heartbeat[] = []
const maintenances: Maintenance[] = []

vi.mock('@/db/sqlite-client', () => ({
  sqliteClient: {
    monitorsGetAll: () => Promise.resolve([...monitors]),
    monitorsAdd: vi.fn((m: Omit<Monitor, 'id'>) => {
      const created = { ...m, id: monitors.length + 1 } as Monitor
      monitors.push(created)
      return Promise.resolve(created)
    }),
    monitorsUpdate: vi.fn(() => Promise.resolve()),
    monitorsDelete: vi.fn((id: number) => {
      const idx = monitors.findIndex(m => m.id === id)
      if (idx >= 0) monitors.splice(idx, 1)
      return Promise.resolve()
    }),
    heartbeatsQuery: () => Promise.resolve([...heartbeats]),
    maintenancesGetAll: () => Promise.resolve([...maintenances]),
  },
}))

vi.mock('@/shared/settings', () => ({
  getSettings: vi.fn(() => Promise.resolve({
    doh_provider: '', doh_enabled: true, notify_re_alert_minutes: 0,
    notify_on_recovery: true, retention_mode: 'extended',
  })),
}))

describe('MonitorList', () => {
  beforeEach(() => {
    monitors.length = 0
    heartbeats.length = 0
    maintenances.length = 0
    vi.useFakeTimers()
    ;(globalThis as any).chrome = createChromeMock({
      runtime: {
        sendMessage: vi.fn(() => Promise.resolve()),
      },
      storage: {
        local: {
          get: vi.fn((_key: string, callback: (result: Record<string, unknown>) => void) => {
            callback({})
          }),
        },
      },
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('モニターがない場合は empty メッセージを表示する', async () => {
    const wrapper = mount(MonitorList, { shallow: true })
    await flushPromises()
    expect(wrapper.text()).toContain('監視対象がありません')
  })

  it('ローディング中は読み込み中メッセージを表示する', async () => {
    // monitosGetAll が never resolve するようにしてローディング状態を検証
    const wrapper = mount(MonitorList, { shallow: true })
    // flushPromises せずに即座にテキストを確認
    expect(wrapper.text()).toContain('読み込み中...')
  })

  it('モニターがある場合は MonitorCard をレンダリングする', async () => {
    monitors.push({ id: 1, name: 'API', type: 'http', url: 'https://api.com', hash_mode: 'path', interval_sec: 60, active: true })
    monitors.push({ id: 2, name: 'DB', type: 'http-port', url: 'db.com:5432', hash_mode: 'path', interval_sec: 60, active: true })

    const wrapper = mount(MonitorList, { shallow: true })
    await flushPromises()

    const cards = wrapper.findAllComponents({ name: 'MonitorCard' })
    expect(cards).toHaveLength(2)
    expect(cards[0].props('monitor').name).toBe('API')
    expect(cards[1].props('monitor').name).toBe('DB')
  })

  it('「監視を追加」ボタンを押すと AddMonitorModal が表示される', async () => {
    const wrapper = mount(MonitorList, { shallow: true })
    await flushPromises()

    expect(wrapper.findComponent({ name: 'AddMonitorModal' }).exists()).toBe(false)

    await wrapper.find('button').trigger('click')
    await flushPromises()

    expect(wrapper.findComponent({ name: 'AddMonitorModal' }).exists()).toBe(true)
  })

  it('タグがある場合はタグフィルタボタンを表示する', async () => {
    monitors.push(
      { id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true, tags: ['prod'] },
      { id: 2, name: 'B', type: 'http', url: 'https://b.com', hash_mode: 'path', interval_sec: 60, active: true, tags: ['staging'] },
    )

    const wrapper = mount(MonitorList, { shallow: true })
    await flushPromises()

    expect(wrapper.text()).toContain('すべて')
    expect(wrapper.text()).toContain('prod')
    expect(wrapper.text()).toContain('staging')
  })

  it('タグフィルタでモニターを絞り込む', async () => {
    monitors.push(
      { id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true, tags: ['prod'] },
      { id: 2, name: 'B', type: 'http', url: 'https://b.com', hash_mode: 'path', interval_sec: 60, active: true, tags: ['staging'] },
    )

    const wrapper = mount(MonitorList, { shallow: true })
    await flushPromises()

    let cards = wrapper.findAllComponents({ name: 'MonitorCard' })
    expect(cards).toHaveLength(2)

    // Click 'prod' tag button
    const tagBtns = wrapper.findAll('button')
    const prodBtn = tagBtns.find(b => b.text() === 'prod')!
    await prodBtn.trigger('click')
    await flushPromises()

    cards = wrapper.findAllComponents({ name: 'MonitorCard' })
    expect(cards).toHaveLength(1)
    expect(cards[0].props('monitor').name).toBe('A')
  })

  it('「すべて」タグボタンでフィルタを解除する', async () => {
    monitors.push(
      { id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true, tags: ['prod'] },
      { id: 2, name: 'B', type: 'http', url: 'https://b.com', hash_mode: 'path', interval_sec: 60, active: true, tags: ['staging'] },
    )

    const wrapper = mount(MonitorList, { shallow: true })
    await flushPromises()

    // Filter to 'prod'
    const prodBtn = wrapper.findAll('button').find(b => b.text() === 'prod')!
    await prodBtn.trigger('click')
    await flushPromises()
    expect(wrapper.findAllComponents({ name: 'MonitorCard' })).toHaveLength(1)

    // Click 'すべて'
    const allBtn = wrapper.findAll('button').find(b => b.text() === 'すべて')!
    await allBtn.trigger('click')
    await flushPromises()
    expect(wrapper.findAllComponents({ name: 'MonitorCard' })).toHaveLength(2)
  })

  it('モニタークリックで ProbeLog を表示する', async () => {
    monitors.push(
      { id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true },
    )

    const wrapper = mount(MonitorList, { shallow: true })
    await flushPromises()

    // ProbeLog should not be visible initially (no selection)
    expect(wrapper.findComponent({ name: 'ProbeLog' }).exists()).toBe(false)

    // Simulate card select event
    const card = wrapper.findComponent({ name: 'MonitorCard' })
    card.vm.$emit('select', 1)
    await flushPromises()

    expect(wrapper.findComponent({ name: 'ProbeLog' }).exists()).toBe(true)
  })

  it('モニター削除で MonitorCard が減る', async () => {
    monitors.push(
      { id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true },
    )

    const wrapper = mount(MonitorList, { shallow: true })
    await flushPromises()
    expect(wrapper.findAllComponents({ name: 'MonitorCard' })).toHaveLength(1)

    const card = wrapper.findComponent({ name: 'MonitorCard' })
    card.vm.$emit('delete', 1)
    await flushPromises()

    expect(wrapper.findAllComponents({ name: 'MonitorCard' })).toHaveLength(0)
  })
})
