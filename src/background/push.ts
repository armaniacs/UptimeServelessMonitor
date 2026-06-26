import { db } from '@/db'
import { updateBadge } from './badge'
import type { Monitor, AppSettings } from '@/shared/types'

export async function handlePushHeartbeat(token: string): Promise<void> {
  const monitor = await db.monitors
    .filter(m => m.type === 'push' && m.push_token === token && m.active === true)
    .first()
  if (!monitor) return // 不正トークン → 無視

  await db.heartbeats.add({
    monitor_id: monitor.id!,
    status: 1,
    ping_ms: 0,
    message: 'push received',
    time: Date.now(),
  })
  await updateBadge()
}

export async function checkPushTimeout(
  monitor: Monitor,
  settings: AppSettings,
  now: number,
  notify: (monitor: Monitor, newStatus: 0 | 1, settings: AppSettings) => Promise<void>
): Promise<void> {
  const latest = await db.heartbeats
    .where('monitor_id')
    .equals(monitor.id!)
    .reverse()
    .limit(1)
    .first()

  const timeoutMs = monitor.interval_sec * 1000 * 2 // 2倍の猶予

  if (latest && now - latest.time < timeoutMs) return // まだタイムアウトしていない
  if (latest?.status === 0) return // すでにDOWN記録済みで変化なし

  const heartbeat = {
    monitor_id: monitor.id!,
    status: 0 as const,
    ping_ms: 0,
    message: `push timeout: no heartbeat for ${Math.round((now - (latest?.time ?? now)) / 1000)}s`,
    time: now,
  }
  await db.heartbeats.add(heartbeat)
  await notify(monitor, 0, settings)
}
