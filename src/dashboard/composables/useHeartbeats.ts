import { ref, onMounted, watch, type Ref } from 'vue'
import { db } from '@/db'
import type { Heartbeat } from '@/shared/types'

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000

export function useHeartbeats(monitorId: number | Ref<number>) {
  const heartbeats = ref<Heartbeat[]>([])
  const loading = ref(true)

  function getId(): number {
    return typeof monitorId === 'object' ? monitorId.value : monitorId
  }

  async function load() {
    const id = getId()
    if (id < 0) {
      heartbeats.value = []
      loading.value = false
      return
    }
    const cutoff = Date.now() - NINETY_DAYS_MS
    heartbeats.value = await db.heartbeats
      .where('monitor_id')
      .equals(id)
      .and(h => h.time >= cutoff)
      .sortBy('time')
    loading.value = false
  }

  db.heartbeats.hook('creating', () => void load())

  if (typeof monitorId === 'object') {
    watch(monitorId, () => void load(), { immediate: false })
  }

  onMounted(load)

  return { heartbeats, loading }
}
