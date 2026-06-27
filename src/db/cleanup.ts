import type { UsmDatabase } from './schema'

const RETENTION_DAYS = 90
export const DEFAULT_MAX_PER_MONITOR = 100_000

export async function pruneHeartbeats(
  db: UsmDatabase,
  maxPerMonitor = DEFAULT_MAX_PER_MONITOR,
  now = Date.now()
): Promise<void> {
  const cutoff = now - RETENTION_DAYS * 24 * 60 * 60 * 1000

  await db.heartbeats.where('time').below(cutoff).delete()

  // heartbeats に存在する monitor_id を使う（monitors テーブルの PKリセット問題を回避）
  const allBeats = await db.heartbeats.toArray()
  const monitorIds = [...new Set(allBeats.map(h => h.monitor_id))]
  for (const id of monitorIds) {
    const count = await db.heartbeats.where('monitor_id').equals(id).count()
    if (count > maxPerMonitor) {
      const excess = count - maxPerMonitor
      const oldest = await db.heartbeats
        .where('monitor_id')
        .equals(id)
        .sortBy('time')
      const toDelete = oldest.slice(0, excess).map(h => h.id!)
      if (toDelete.length > 0) {
        await db.heartbeats.bulkDelete(toDelete)
      }
    }
  }
}
