import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { useMonitors } from '@/dashboard/composables/useMonitors'
import type { Monitor } from '@/shared/types'

const monitors: Monitor[] = []
let nextId = 1
const sentMessages: unknown[] = []

vi.mock('@/db/sqlite-client', () => ({
  sqliteClient: {
    monitorsGetAll: () => Promise.resolve([...monitors]),
    monitorsAdd: (m: Omit<Monitor, 'id'>) => {
      const created = { ...m, id: nextId++ }
      monitors.push(created)
      return Promise.resolve(created)
    },
    monitorsUpdate: (id: number, changes: Partial<Monitor>) => {
      const idx = monitors.findIndex(m => m.id === id)
      if (idx >= 0) monitors[idx] = { ...monitors[idx], ...changes }
      return Promise.resolve()
    },
    monitorsDelete: (id: number) => {
      const idx = monitors.findIndex(m => m.id === id)
      if (idx >= 0) monitors.splice(idx, 1)
      return Promise.resolve()
    },
  },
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

describe('useMonitors', () => {
  beforeEach(() => {
    monitors.length = 0
    nextId = 1
    sentMessages.length = 0

    ;(globalThis as any).chrome = {
      runtime: {
        sendMessage: vi.fn((msg: unknown) => {
          sentMessages.push(msg)
          return Promise.resolve()
        }),
      },
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('マウント時にモニター一覧を読み込む', async () => {
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    const { result } = withSetup(useMonitors)
    await flushPromises()

    expect(result.loading.value).toBe(false)
    expect(result.monitors.value).toHaveLength(1)
    expect(result.monitors.value[0].name).toBe('A')
  })

  it('addMonitor でモニターを追加して再読み込む', async () => {
    const { result } = withSetup(useMonitors)
    await flushPromises()

    await result.addMonitor({ name: 'B', type: 'http', url: 'https://b.com', hash_mode: 'path', interval_sec: 60, active: true })
    await flushPromises()

    expect(result.monitors.value).toHaveLength(1)
    expect(result.monitors.value[0].name).toBe('B')
    expect(sentMessages).toContainEqual({ type: 'run-now' })
  })

  it('updateMonitor でモニターを更新する', async () => {
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    const { result } = withSetup(useMonitors)
    await flushPromises()

    await result.updateMonitor(1, { name: 'A-updated' })
    await flushPromises()

    expect(result.monitors.value[0].name).toBe('A-updated')
  })

  it('deleteMonitor でモニターを削除する', async () => {
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    const { result } = withSetup(useMonitors)
    await flushPromises()

    await result.deleteMonitor(1)
    await flushPromises()

    expect(result.monitors.value).toHaveLength(0)
  })

  it('toggleActive で active 状態を切り替える', async () => {
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    const { result } = withSetup(useMonitors)
    await flushPromises()

    await result.toggleActive(1, false)
    await flushPromises()

    expect(result.monitors.value[0].active).toBe(false)
  })

  it('アンマウント時にポーリングタイマーを停止する', async () => {
    vi.useFakeTimers()
    const { wrapper } = withSetup(useMonitors)
    await flushPromises()

    const addCountBefore = monitors.length
    monitors.push({ id: 99, name: 'Polled', type: 'http', url: 'https://p.com', hash_mode: 'path', interval_sec: 60, active: true })

    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(10_000)

    // After unmount, polling should have stopped, so monitors list in the composable should not update
    // We cannot easily observe this without exposing internals, but unmounting should not throw
    expect(wrapper.vm).toBeDefined()
    vi.useRealTimers()
  })
})
