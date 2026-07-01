import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { buildChartData } from '@/dashboard/response-chart-logic'
import ResponseTimeChart from '@/dashboard/components/ResponseTimeChart.vue'
import type { Heartbeat } from '@/shared/types'

// Chart.js をモック
vi.mock('chart.js', () => {
  const mockChart = vi.fn().mockImplementation(() => ({
    destroy: vi.fn(),
    data: { datasets: [{ borderWidth: 3 }] },
  }))
  return {
    Chart: Object.assign(mockChart, {
      register: vi.fn(),
    }),
    LineController: {},
    LineElement: {},
    PointElement: {},
    LinearScale: {},
    TimeScale: {},
    Tooltip: {},
    Filler: {},
  }
})
vi.mock('chartjs-adapter-date-fns', () => ({}))

function makeHb(status: 0 | 1, ping_ms: number, time: number): Heartbeat {
  return { monitor_id: 1, status, ping_ms, message: '', time }
}

describe('buildChartData', () => {
  it('status=0のheatbeatを除外する', () => {
    const beats = [makeHb(1, 100, 1000), makeHb(0, 200, 2000), makeHb(1, 150, 3000)]
    const data = buildChartData(beats)
    expect(data.length).toBe(2)
    expect(data.every(d => d.y !== 200)).toBe(true)
  })

  it('200件を超えたら最新200件のみ返す', () => {
    const beats = Array.from({ length: 205 }, (_, i) => makeHb(1, i, i))
    const data = buildChartData(beats)
    expect(data.length).toBe(200)
    // 最新200件 → time が 5〜204
    expect(data[0].x).toBe(5)
  })

  it('{ x: time, y: ping_ms } 形式である', () => {
    const beats = [makeHb(1, 123, 999)]
    const data = buildChartData(beats)
    expect(data[0]).toEqual({ x: 999, y: 123 })
  })

  it('空配列は空を返す', () => {
    expect(buildChartData([])).toEqual([])
  })
})

describe('ResponseTimeChart lineWidth prop', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('lineWidth prop を受け取ることができる', () => {
    const wrapper = mount(ResponseTimeChart, {
      props: { heartbeats: [], lineWidth: 5 },
    })
    expect(wrapper.props('lineWidth')).toBe(5)
    wrapper.unmount()
  })

  it('lineWidth prop が未指定の場合は undefined になる', () => {
    const wrapper = mount(ResponseTimeChart, {
      props: { heartbeats: [] },
    })
    expect(wrapper.props('lineWidth')).toBeUndefined()
    wrapper.unmount()
  })
})
