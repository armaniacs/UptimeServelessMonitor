import type { Heartbeat } from '@/shared/types'

export interface MonitorStats {
  currentPing: number | null
  avgPing24h: number | null
  uptime24h: number | null
  uptime30d: number | null
  uptime90d: number | null
}

const H24 = 24 * 60 * 60 * 1000
const H30D = 30 * H24
const H90D = 90 * H24

function uptimeInWindow(heartbeats: Heartbeat[], from: number, to: number): number | null {
  const inWindow = heartbeats.filter(h => h.time >= from && h.time <= to)
  if (inWindow.length === 0) return null
  const upCount = inWindow.filter(h => h.status === 1).length
  return (upCount / inWindow.length) * 100
}

function avgPingInWindow(heartbeats: Heartbeat[], from: number, to: number): number | null {
  const upInWindow = heartbeats.filter(h => h.status === 1 && h.time >= from && h.time <= to)
  if (upInWindow.length === 0) return null
  return Math.round(upInWindow.reduce((sum, h) => sum + h.ping_ms, 0) / upInWindow.length)
}

export function computeStats(heartbeats: Heartbeat[], now = Date.now()): MonitorStats {
  if (heartbeats.length === 0) {
    return { currentPing: null, avgPing24h: null, uptime24h: null, uptime30d: null, uptime90d: null }
  }

  const latest = heartbeats.reduce((a, b) => (a.time > b.time ? a : b))
  const currentPing = latest.status === 1 ? latest.ping_ms : null

  const t24 = now - H24
  const t30d = now - H30D
  const t90d = now - H90D

  return {
    currentPing,
    avgPing24h: avgPingInWindow(heartbeats, t24, now),
    uptime24h: uptimeInWindow(heartbeats, t24, now),
    uptime30d: uptimeInWindow(heartbeats, t30d, now),
    uptime90d: uptimeInWindow(heartbeats, t90d, now),
  }
}
