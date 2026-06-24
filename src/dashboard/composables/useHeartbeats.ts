import { ref, onMounted } from 'vue'
import { db } from '@/db'
import type { Heartbeat } from '@/shared/types'

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000

export function useHeartbeats(monitorId: number) {
  const heartbeats = ref<Heartbeat[]>([])
  const loading = ref(true)

  async function load() {
    const cutoff = Date.now() - NINETY_DAYS_MS
    heartbeats.value = await db.heartbeats
      .where('monitor_id')
      .equals(monitorId)
      .and(h => h.time >= cutoff)
      .sortBy('time')
    loading.value = false
  }

  db.heartbeats.hook('creating', () => void load())

  onMounted(load)

  return { heartbeats, loading }
}
