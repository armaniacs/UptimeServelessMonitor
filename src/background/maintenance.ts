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
  const [startH, startM] = (maintenance.start_time ?? '00:00').split(':').map(Number)
  const startMinutes = startH * 60 + startM
  const nowMinutes = d.getHours() * 60 + d.getMinutes()
  const duration = maintenance.duration_minutes ?? 0
  const endMinutes = startMinutes + duration

  // 同じ曜日のメンテナンス期間内かチェック
  if (maintenance.weekdays?.includes(weekday)) {
    if (endMinutes <= 1440) {
      // 日付を跨がない場合
      if (nowMinutes >= startMinutes && nowMinutes < endMinutes) return true
    } else {
      // 日付を跨ぐ場合（開始〜 midnight）
      if (nowMinutes >= startMinutes) return true
    }
  }

  // 日付を跨ぐメンテナンスの場合、前日の曜日もチェック
  if (endMinutes > 1440) {
    const prevDay = (weekday + 6) % 7  // 前日の曜日
    if (maintenance.weekdays?.includes(prevDay)) {
      // 前日開始のメンテナンスの途中（0:00〜終了時刻）かチェック
      const overflowEndMinutes = endMinutes - 1440
      if (nowMinutes < overflowEndMinutes) return true
    }
  }

  return false
}
