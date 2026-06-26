import { db } from '@/db'

export async function updateBadge(): Promise<void> {
  // テスト環境では chrome.action が存在しないため安全に抜ける
  if (typeof chrome === 'undefined' || !chrome.action) return

  const monitors = await db.monitors.filter(m => m.active === true).toArray()
  if (monitors.length === 0) {
    chrome.action.setBadgeText({ text: '' })
    return
  }

  let downCount = 0
  for (const monitor of monitors) {
    const latest = await db.heartbeats
      .where('monitor_id')
      .equals(monitor.id!)
      .reverse()
      .limit(1)
      .first()
    if (latest && latest.status === 0) downCount++
  }

  if (downCount === 0) {
    chrome.action.setBadgeText({ text: '' })
  } else {
    chrome.action.setBadgeText({ text: downCount > 99 ? '99+' : String(downCount) })
    chrome.action.setBadgeBackgroundColor({ color: '#ef4444' })
  }
}
