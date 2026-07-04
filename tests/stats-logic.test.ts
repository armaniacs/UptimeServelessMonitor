import { describe, it, expect } from 'vitest'
import { computeStats } from '../src/dashboard/stats-logic'
import type { Heartbeat } from '../src/shared/types'

const NOW = 1_000_000_000_000
const H24 = 24 * 60 * 60 * 1000
const H30D = 30 * H24
const H90D = 90 * H24

function hb(status: 0 | 1, ping_ms: number, offsetMs: number): Heartbeat {
  return { id: 1, monitor_id: 1, status, ping_ms, message: '', time: NOW - offsetMs }
}

describe('computeStats', () => {
  it('空配列のとき全てnullを返す', () => {
    const s = computeStats([], NOW)
    expect(s.currentPing).toBeNull()
    expect(s.avgPing24h).toBeNull()
    expect(s.uptime24h).toBeNull()
    expect(s.uptime30d).toBeNull()
    expect(s.uptime90d).toBeNull()
  })

  it('最新ハートビートがUPのとき currentPing を返す', () => {
    const hbs = [hb(1, 200, H24 * 2), hb(1, 150, 1000)]
    expect(computeStats(hbs, NOW).currentPing).toBe(150)
  })

  it('最新ハートビートがDOWNのとき currentPing は null', () => {
    const hbs = [hb(1, 200, 5000), hb(0, 0, 1000)]
    expect(computeStats(hbs, NOW).currentPing).toBeNull()
  })

  it('全UP: avgPing24h と稼働率100%', () => {
    const hbs = [hb(1, 100, 1000), hb(1, 200, 2000), hb(1, 300, 3000)]
    const s = computeStats(hbs, NOW)
    expect(s.avgPing24h).toBe(200)
    expect(s.uptime24h).toBeCloseTo(100, 1)
  })

  it('全DOWN: avgPing24h は null、稼働率 0%', () => {
    const hbs = [hb(0, 0, 1000), hb(0, 0, 2000)]
    const s = computeStats(hbs, NOW)
    expect(s.avgPing24h).toBeNull()
    expect(s.uptime24h).toBeCloseTo(0, 1)
  })

  it('UP/DOWN 混在 5:5 → 稼働率 50%', () => {
    const hbs = [
      hb(1, 100, 1000), hb(1, 100, 2000), hb(1, 100, 3000), hb(1, 100, 4000), hb(1, 100, 5000),
      hb(0, 0, 6000), hb(0, 0, 7000), hb(0, 0, 8000), hb(0, 0, 9000), hb(0, 0, 10000),
    ]
    expect(computeStats(hbs, NOW).uptime24h).toBeCloseTo(50, 1)
  })

  it('24h境界ちょうどのレコードは含む', () => {
    const exactly24h = hb(1, 999, H24)
    const s = computeStats([exactly24h], NOW)
    expect(s.uptime24h).toBeCloseTo(100, 1)
  })

  it('24h境界より1ms古いレコードは uptime24h の計算対象外', () => {
    const just_outside = hb(1, 999, H24 + 1)
    const s = computeStats([just_outside], NOW)
    expect(s.uptime24h).toBeNull()
  })

  it('30d稼働率: 24hより古く30d以内のデータを含む', () => {
    const hbs = [hb(1, 100, H24 * 2), hb(0, 0, H24 * 3)]
    const s = computeStats(hbs, NOW)
    expect(s.uptime30d).toBeCloseTo(50, 1)
  })

  it('90d稼働率: 30dより古く90d以内のデータを含む', () => {
    const hbs = [hb(1, 100, H24 * 60), hb(0, 0, H24 * 61)]
    const s = computeStats(hbs, NOW)
    expect(s.uptime90d).toBeCloseTo(50, 1)
  })

  it('ping_ms=0 のUPレコードは avgPing=0 を返す（nullではない）', () => {
    const hbs = [hb(1, 0, 1000)]
    expect(computeStats(hbs, NOW).avgPing24h).toBe(0)
  })
})
