import { describe, it, expect } from 'vitest'
import { computeSlots, computeUptime } from '@/dashboard/heartbeat-bar-logic'
import type { Heartbeat } from '@/shared/types'

const DAY = 24 * 60 * 60 * 1000

function makeHeartbeat(daysAgo: number, status: 0 | 1): Heartbeat {
  return { monitor_id: 1, status, ping_ms: 100, message: '', time: Date.now() - daysAgo * DAY }
}

describe('computeSlots', () => {
  it('全UP → 全スロットが up', () => {
    const beats = [makeHeartbeat(1, 1), makeHeartbeat(2, 1)]
    const slots = computeSlots(beats, 90)
    expect(slots.filter(s => s === 'up').length).toBeGreaterThan(0)
    expect(slots.filter(s => s === 'down').length).toBe(0)
  })

  it('1日DOWNあり → その日のスロットが down', () => {
    const beats = [makeHeartbeat(1, 1), makeHeartbeat(2, 0)]
    const slots = computeSlots(beats, 90)
    expect(slots.some(s => s === 'down')).toBe(true)
  })

  it('空配列 → 全スロットが empty', () => {
    const slots = computeSlots([], 90)
    expect(slots.every(s => s === 'empty')).toBe(true)
  })

  it('スロット数は指定したdays数と一致する', () => {
    expect(computeSlots([], 90).length).toBe(90)
    expect(computeSlots([], 30).length).toBe(30)
  })
})

describe('computeUptime', () => {
  it('全UP → 100.0', () => {
    expect(computeUptime(['up', 'up', 'up'])).toBe(100.0)
  })

  it('一部DOWN → 正しい割合', () => {
    expect(computeUptime(['up', 'up', 'down', 'up'])).toBe(75.0)
  })

  it('全empty → null', () => {
    expect(computeUptime(['empty', 'empty'])).toBeNull()
  })

  it('UP 6件 / 全7件 → 85.7', () => {
    const slots = Array(6).fill('up').concat(['down']) as Array<'up' | 'down' | 'empty'>
    expect(computeUptime(slots)).toBe(85.7)
  })
})
