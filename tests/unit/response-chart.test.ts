import { describe, it, expect } from 'vitest'
import { buildChartData } from '@/dashboard/response-chart-logic'
import type { Heartbeat } from '@/shared/types'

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
