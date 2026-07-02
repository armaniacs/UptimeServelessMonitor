import { sqliteClient as db } from '@/db/sqlite-client'
import { updateBadge } from './badge'
import { recordAndCheckRateLimit } from './rate-limiter'
import { timingSafeEqual } from '@/shared/timing-safe'
import { isValidPushToken } from '@/shared/types'
import type { Monitor, AppSettings } from '@/shared/types'

export async function handlePushHeartbeat(token: string): Promise<void> {
  if (!isValidPushToken(token)) {
    console.warn('[USM] invalid push token format')
    return
  }

  if (await recordAndCheckRateLimit(token)) {
    console.warn('[USM] push heartbeat rate limited')
    return
  }

  const monitors = await db.monitorsGetAll()
  const monitor = monitors.find(m =>
    m.type === 'push' &&
    m.active &&
    m.id != null &&
    m.push_token &&
    timingSafeEqual(m.push_token, token)
  )

  if (!monitor) {
    console.warn('[USM] invalid push token')
    return
  }

  await db.heartbeatsAdd({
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
  const [latest] = await db.heartbeatsRecent(monitor.id!, 1)

  const timeoutMs = monitor.interval_sec * 1000 * 2

  if (latest && now - latest.time < timeoutMs) return
  if (latest?.status === 0) return

  const heartbeat = {
    monitor_id: monitor.id!,
    status: 0 as const,
    ping_ms: 0,
    message: `push timeout: no heartbeat for ${Math.round((now - (latest?.time ?? now)) / 1000)}s`,
    time: now,
  }
  await db.heartbeatsAdd(heartbeat)
  await notify(monitor, 0, settings)
}
