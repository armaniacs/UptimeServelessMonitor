import { sqliteClient as db } from '@/db/sqlite-client'

export async function updateBadge(): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.action) return

  const monitors = await db.monitorsGetAll()
  const active = monitors.filter(m => m.active)
  if (active.length === 0) {
    chrome.action.setBadgeText({ text: '' })
    return
  }

  let downCount = 0
  for (const monitor of active) {
    const [latest] = await db.heartbeatsRecent(monitor.id!, 1)
    if (latest && latest.status === 0) downCount++
  }

  if (downCount === 0) {
    chrome.action.setBadgeText({ text: '' })
  } else {
    chrome.action.setBadgeText({ text: downCount > 99 ? '99+' : String(downCount) })
    chrome.action.setBadgeBackgroundColor({ color: '#ef4444' })
  }
}
