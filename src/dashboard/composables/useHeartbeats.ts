import { ref, onMounted, onUnmounted, watch, type Ref } from 'vue'
import { sqliteClient as db } from '@/db/sqlite-client'
import { getSettings } from '@/shared/settings'
import type { Heartbeat } from '@/shared/types'

const FIFTEEN_MONTHS_MS = 15 * 30 * 24 * 60 * 60 * 1000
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
    try {
      const settings = await getSettings()
      const mode = settings.retention_mode
      const cutoff = Date.now() - FIFTEEN_MONTHS_MS
      heartbeats.value = await db.heartbeatsQuery(id, cutoff, mode)
    } catch (err) {
      console.error('[USM dashboard] failed to load heartbeats', err)
    } finally {
      loading.value = false
    }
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
