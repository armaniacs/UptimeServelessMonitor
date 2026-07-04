import { ref, onMounted, onUnmounted } from 'vue'
import { sqliteClient as db } from '@/db/sqlite-client'
import type { Monitor } from '@/shared/types'

const POLL_INTERVAL_MS = 5_000

export function useMonitors() {
  const monitors = ref<Monitor[]>([])
  const loading = ref(true)
  let timer: ReturnType<typeof setInterval> | null = null

  async function load() {
    try {
      monitors.value = await db.monitorsGetAll()
    } catch (err) {
      console.error('[USM dashboard] failed to load monitors', err)
    } finally {
      loading.value = false
    }
  }

  async function addMonitor(monitor: Omit<Monitor, 'id'>) {
    await db.monitorsAdd(monitor)
    await load()
    chrome.runtime.sendMessage({ type: 'run-now' }).catch(() => {})
  }

  async function updateMonitor(id: number, changes: Partial<Monitor>) {
    await db.monitorsUpdate(id, changes)
    await load()
  }

  async function deleteMonitor(id: number) {
    await db.monitorsDelete(id)
    await load()
  }

  async function toggleActive(id: number, active: boolean) {
    await updateMonitor(id, { active })
  }

  onMounted(() => {
    void load()
    timer = setInterval(() => void load(), POLL_INTERVAL_MS)
  })

  onUnmounted(() => {
    if (timer != null) clearInterval(timer)
  })

  return { monitors, loading, addMonitor, updateMonitor, deleteMonitor, toggleActive }
}
