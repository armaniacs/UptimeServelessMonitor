import { ref, onMounted, onUnmounted, watch, type Ref } from 'vue'
import { sqliteClient as db } from '@/db/sqlite-client'
import type { Heartbeat } from '@/shared/types'

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000
const POLL_INTERVAL_MS = 10_000

export function useHeartbeats(monitorId: number | Ref<number>) {
  const heartbeats = ref<Heartbeat[]>([])
  const loading = ref(true)
  let timer: ReturnType<typeof setInterval> | null = null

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
    heartbeats.value = await db.heartbeatsQuery(id, cutoff)
    loading.value = false
  }

  if (typeof monitorId === 'object') {
    watch(monitorId, () => void load(), { immediate: false })
  }

  onMounted(() => {
    void load()
    timer = setInterval(() => void load(), POLL_INTERVAL_MS)
  })

  onUnmounted(() => {
    if (timer != null) clearInterval(timer)
  })

  return { heartbeats, loading }
}
