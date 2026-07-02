import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import MaintenancePanel from '@/dashboard/components/MaintenancePanel.vue'

vi.mock('@/db/sqlite-client', () => ({
  sqliteClient: {
    maintenancesGetAll: vi.fn(() => Promise.resolve([])),
    maintenancesAdd: vi.fn(() => Promise.resolve()),
    maintenancesDelete: vi.fn(() => Promise.resolve()),
    monitorsGetAll: vi.fn(() => Promise.resolve([])),
  },
}))

describe('MaintenancePanel', () => {
  beforeEach(() => {
    vi.spyOn(window, 'dispatchEvent').mockImplementation(() => true)
  })

  afterEach(() => { vi.restoreAllMocks() })

  it('全 input 要素が label または aria-label と関連付けられている', async () => {
    const wrapper = mount(MaintenancePanel, { shallow: true })
    await flushPromises()

    // recurring モードの入力欄
    const recurringPairs = [
      { input: '#maintenance-title', label: 'label[for="maintenance-title"]' },
      { input: '#maintenance-start-time', label: 'label[for="maintenance-start-time"]' },
      { input: '#maintenance-duration', label: 'label[for="maintenance-duration"]' },
    ]
    for (const { input, label } of recurringPairs) {
      expect(wrapper.find(input).exists(), `missing input: ${input}`).toBe(true)
      expect(wrapper.find(label).exists(), `missing label: ${label}`).toBe(true)
    }

    // once モードに切り替え
    const onceBtn = wrapper.findAll('button').find(b => b.text().includes('単発'))
    expect(onceBtn).toBeDefined()
    await onceBtn!.trigger('click')
    await flushPromises()

    const oncePairs = [
      { input: '#maintenance-start-at', label: 'label[for="maintenance-start-at"]' },
      { input: '#maintenance-end-at', label: 'label[for="maintenance-end-at"]' },
    ]
    for (const { input, label } of oncePairs) {
      expect(wrapper.find(input).exists(), `missing input: ${input}`).toBe(true)
      expect(wrapper.find(label).exists(), `missing label: ${label}`).toBe(true)
    }
  })
})
