import { describe, it, expect } from 'vitest'
import { isInMaintenance } from '@/background/maintenance'
import type { Maintenance } from '@/shared/types'

describe('isInMaintenance', () => {
  // 日曜(0) 02:00〜04:00 (120分) の recurring メンテナンス
  const recurring: Maintenance = {
    title: '週次メンテ',
    monitor_ids: [],   // 全対象
    type: 'recurring',
    weekdays: [0],     // 日曜
    start_time: '02:00',
    duration_minutes: 120,
  }

  it('日曜 03:00 はメンテナンス期間内', () => {
    // 2026-06-28 (日曜) 03:00 JST
    const now = new Date('2026-06-28T03:00:00+09:00').getTime()
    expect(isInMaintenance(recurring, 1, now)).toBe(true)
  })

  it('月曜 03:00 はメンテナンス期間外', () => {
    const now = new Date('2026-06-29T03:00:00+09:00').getTime()  // 月曜
    expect(isInMaintenance(recurring, 1, now)).toBe(false)
  })

  it('日曜 05:00 は終了後（期間外）', () => {
    const now = new Date('2026-06-28T05:00:00+09:00').getTime()
    expect(isInMaintenance(recurring, 1, now)).toBe(false)
  })

  it('開始時刻ちょうどは期間内', () => {
    const now = new Date('2026-06-28T02:00:00+09:00').getTime()
    expect(isInMaintenance(recurring, 1, now)).toBe(true)
  })

  it('終了時刻ちょうどは期間外', () => {
    const now = new Date('2026-06-28T04:00:00+09:00').getTime()
    expect(isInMaintenance(recurring, 1, now)).toBe(false)
  })

  it('日付を跨ぐメンテナンス (23:00 + 120分, 0:30) は期間内（既知のバグ: 復旧が必要）', () => {
    // 土曜(6) 23:00 開始、120分（=01:00終了）の翌日日曜(0) 0:30
    // 現在の実装は endMinutes=1500 > 1440 を考慮せず、日付跨ぎで false を返す
    const m: Maintenance = {
      title: '夜間メンテ',
      monitor_ids: [],
      type: 'recurring',
      weekdays: [6],
      start_time: '23:00',
      duration_minutes: 120,
    }
    // 2026-06-28 (日曜=weekday 0) 00:30 — 土曜の23:00開始メンテナンス中
    const now = new Date('2026-06-28T00:30:00+09:00').getTime()
    // 本来は true であるべき (endMinutes=1500 → nowMinutes=30 のため)
    // BUG: 日付跨ぎのメンテナンスは現在の実装で検出できず、常に false になる
    expect(isInMaintenance(m, 1, now)).toBe(true)
  })

  it('monitor_ids 指定あり: 対象モニター → true', () => {
    const m: Maintenance = { ...recurring, monitor_ids: [42] }
    const now = new Date('2026-06-28T03:00:00+09:00').getTime()
    expect(isInMaintenance(m, 42, now)).toBe(true)
  })

  it('monitor_ids 指定あり: 対象外モニター → false', () => {
    const m: Maintenance = { ...recurring, monitor_ids: [42] }
    const now = new Date('2026-06-28T03:00:00+09:00').getTime()
    expect(isInMaintenance(m, 99, now)).toBe(false)
  })

  // 単発メンテナンス
  const once: Maintenance = {
    title: '単発メンテ',
    monitor_ids: [],
    type: 'once',
    start_at: new Date('2026-07-01T10:00:00+09:00').getTime(),
    end_at:   new Date('2026-07-01T12:00:00+09:00').getTime(),
  }

  it('単発: 期間中 → true', () => {
    const now = new Date('2026-07-01T11:00:00+09:00').getTime()
    expect(isInMaintenance(once, 1, now)).toBe(true)
  })

  it('単発: 開始前 → false', () => {
    const now = new Date('2026-07-01T09:00:00+09:00').getTime()
    expect(isInMaintenance(once, 1, now)).toBe(false)
  })

  it('単発: 終了後 → false', () => {
    const now = new Date('2026-07-01T13:00:00+09:00').getTime()
    expect(isInMaintenance(once, 1, now)).toBe(false)
  })

  it('単発: 開始時刻ちょうど → true', () => {
    const now = new Date('2026-07-01T10:00:00+09:00').getTime()
    expect(isInMaintenance(once, 1, now)).toBe(true)
  })

  it('単発: 終了時刻ちょうど → false', () => {
    const now = new Date('2026-07-01T12:00:00+09:00').getTime()
    expect(isInMaintenance(once, 1, now)).toBe(false)
  })
})
