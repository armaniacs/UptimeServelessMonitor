import { sqliteClient as db } from '@/db/sqlite-client'

export async function updateBadge(): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.action) return

  const monitors = await db.monitorsGetAll()
  const active = monitors.filter(m => m.active)
  if (active.length === 0) {
    chrome.action.setBadgeText({ text: '' })
    return
  }

  // 全モニターの最新ハートビートを一括取得（N+1 クエリを解消）
  const latestHeartbeats = await db.heartbeatsLatestAll()
  const latestByMonitor = new Map(latestHeartbeats.map(h => [h.monitor_id, h]))

  let downCount = 0
  for (const monitor of active) {
    const latest = latestByMonitor.get(monitor.id!)
    if (latest && latest.status === 0) downCount++
  }

  if (downCount === 0) {
    chrome.action.setBadgeText({ text: '' })
  } else {
    chrome.action.setBadgeText({ text: downCount > 99 ? '99+' : String(downCount) })
    chrome.action.setBadgeBackgroundColor({ color: '#ef4444' })
  }
}
