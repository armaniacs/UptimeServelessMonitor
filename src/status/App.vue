<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { sqliteClient as db } from '@/db/sqlite-client'
import { getSettings } from '@/shared/settings'
import { computeStats } from '@/dashboard/stats-logic'
import { computeOverallStatus } from '@/shared/status-logic'
import HeartbeatBar from '@/dashboard/components/HeartbeatBar.vue'
import { t } from '@/shared/i18n'
import type { Monitor, Heartbeat } from '@/shared/types'

const monitors = ref<Monitor[]>([])
const heartbeatsMap = ref<Map<number, Heartbeat[]>>(new Map())

const FIFTEEN_MONTHS_MS = 15 * 30 * 24 * 60 * 60 * 1000
const REFRESH_INTERVAL_MS = 30_000

async function refresh() {
  const all = await db.monitorsGetAll()
  monitors.value = all.filter(m => m.active)
  const settings = await getSettings()
  const mode = settings.retention_mode
  const map = new Map<number, Heartbeat[]>()
  const cutoff = Date.now() - FIFTEEN_MONTHS_MS
  for (const m of monitors.value) {
    const hbs = await db.heartbeatsQuery(m.id!, cutoff, mode)
    map.set(m.id!, hbs)
  }
  heartbeatsMap.value = map
}

const latestStatusMap = computed(() => {
  const m = new Map<number, { status: 0 | 1 }>()
  for (const monitor of monitors.value) {
    const hbs = heartbeatsMap.value.get(monitor.id!) ?? []
    const latest = hbs[hbs.length - 1]
    m.set(monitor.id!, { status: latest?.status ?? 1 })
  }
  return m
})

const statsMap = computed(() => {
  const m = new Map<number, ReturnType<typeof computeStats>>()
  for (const monitor of monitors.value) {
    m.set(monitor.id!, computeStats(heartbeatsMap.value.get(monitor.id!) ?? []))
  }
  return m
})

const overall = computed(() =>
  computeOverallStatus(monitors.value, latestStatusMap.value)
)

const overallLabel = computed(() => ({
  operational: t('status_operational'),
  partial_outage: t('status_partialOutage'),
  major_outage: t('status_majorOutage'),
}[overall.value]))

const overallColor = computed(() => ({
  operational: 'bg-green-600',
  partial_outage: 'bg-yellow-500',
  major_outage: 'bg-red-600',
}[overall.value]))

onMounted(() => {
  refresh()
  const timer = setInterval(refresh, REFRESH_INTERVAL_MS)
  onUnmounted(() => clearInterval(timer))
})
</script>

<template>
  <div class="min-h-screen bg-gray-950 text-white p-6">
    <h1 class="text-2xl font-bold mb-6">{{ t('status_title') }}</h1>

    <div :class="['rounded-xl px-6 py-4 mb-8 text-lg font-semibold', overallColor]">
      {{ overallLabel }}
    </div>

    <div class="space-y-4">
      <div
        v-for="m in monitors"
        :key="m.id"
        class="bg-gray-900 rounded-xl p-4 space-y-2"
      >
        <div class="flex items-center justify-between">
          <span class="font-medium">{{ m.name }}</span>
          <span
            :class="latestStatusMap.get(m.id!)?.status === 1
              ? 'text-green-400' : 'text-red-400'"
            class="text-sm font-semibold"
          >
            {{ latestStatusMap.get(m.id!)?.status === 1 ? t('status_up') : t('status_down') }}
          </span>
        </div>
        <HeartbeatBar :heartbeats="heartbeatsMap.get(m.id!) ?? []" />
        <div class="text-xs text-gray-500">
          {{ t('status_uptime24h') }}:
          {{ statsMap.get(m.id!)?.uptime24h?.toFixed(2) ?? '--' }}%
        </div>
      </div>
    </div>

    <p class="text-xs text-gray-600 mt-8 text-right">{{ t('status_autoRefresh') }}</p>
  </div>
</template>
