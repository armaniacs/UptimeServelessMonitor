import type { Maintenance } from '@/shared/types'

export function isInMaintenance(
  maintenance: Maintenance,
  monitorId: number,
  now: number
): boolean {
  // monitor_ids が空でない場合、対象モニターかチェック
  if (maintenance.monitor_ids.length > 0 && !maintenance.monitor_ids.includes(monitorId)) {
    return false
  }

  if (maintenance.type === 'once') {
    return now >= (maintenance.start_at ?? 0) && now < (maintenance.end_at ?? 0)
  }

  // recurring
  const d = new Date(now)
  const weekday = d.getDay()  // 0=日, 1=月, ...
  if (!maintenance.weekdays?.includes(weekday)) return false

  const [startH, startM] = (maintenance.start_time ?? '00:00').split(':').map(Number)
  const startMinutes = startH * 60 + startM
  const nowMinutes = d.getHours() * 60 + d.getMinutes()
  const endMinutes = startMinutes + (maintenance.duration_minutes ?? 0)

  return nowMinutes >= startMinutes && nowMinutes < endMinutes
}
