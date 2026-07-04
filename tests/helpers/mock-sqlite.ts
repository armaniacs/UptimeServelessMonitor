import type { Heartbeat } from '@/shared/types'

export function mockHeartbeatsRecent(heartbeats: Heartbeat[], monitorId: number, limit: number): Heartbeat[] {
  return heartbeats
    .filter(h => h.monitor_id === monitorId)
    .sort((a, b) => b.time - a.time)
    .slice(0, limit)
}
