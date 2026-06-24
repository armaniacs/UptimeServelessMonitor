import type { Heartbeat } from '@/shared/types'

export type SlotStatus = 'up' | 'down' | 'empty'

const DAY_MS = 24 * 60 * 60 * 1000

export function computeSlots(heartbeats: Heartbeat[], days: number): SlotStatus[] {
  const now = Date.now()
  return Array.from({ length: days }, (_, i) => {
    const dayStart = now - (days - i) * DAY_MS
    const dayEnd = dayStart + DAY_MS
    const dayBeats = heartbeats.filter(h => h.time >= dayStart && h.time < dayEnd)
    if (dayBeats.length === 0) return 'empty'
    return dayBeats.some(h => h.status === 0) ? 'down' : 'up'
  })
}

export function computeUptime(slots: SlotStatus[]): number | null {
  const filled = slots.filter(s => s !== 'empty')
  if (filled.length === 0) return null
  const upCount = filled.filter(s => s === 'up').length
  return Math.round((upCount / filled.length) * 1000) / 10
}
