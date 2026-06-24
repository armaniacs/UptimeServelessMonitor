import { ref, onMounted } from 'vue'
import { db } from '@/db'
import type { Monitor } from '@/shared/types'

export function useMonitors() {
  const monitors = ref<Monitor[]>([])
  const loading = ref(true)

  async function load() {
    monitors.value = await db.monitors.orderBy('id').toArray()
    loading.value = false
  }

  async function addMonitor(monitor: Omit<Monitor, 'id'>) {
    await db.monitors.add(monitor)
    await load()
    // 追加直後に即時チェックをリクエスト
    chrome.runtime.sendMessage({ type: 'run-now' }).catch(() => {})
  }

  async function updateMonitor(id: number, changes: Partial<Monitor>) {
    await db.monitors.update(id, changes)
    await load()
  }

  async function deleteMonitor(id: number) {
    await db.monitors.delete(id)
    await db.heartbeats.where('monitor_id').equals(id).delete()
    await load()
  }

  async function toggleActive(id: number, active: boolean) {
    await updateMonitor(id, { active })
  }

  // popup ライフサイクルはアプリと同一のため cleanup 不要
  db.monitors.hook('creating', () => void load())
  db.monitors.hook('updating', () => void load())
  db.monitors.hook('deleting', () => void load())

  onMounted(load)

  return { monitors, loading, addMonitor, updateMonitor, deleteMonitor, toggleActive }
}
