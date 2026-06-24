import type { Heartbeat } from '@/shared/types'

export interface ChartPoint {
  x: number
  y: number
}

const MAX_POINTS = 200

export function buildChartData(heartbeats: Heartbeat[]): ChartPoint[] {
  return heartbeats
    .filter(h => h.status === 1)
    .slice(-MAX_POINTS)
    .map(h => ({ x: h.time, y: h.ping_ms }))
}
