<script setup lang="ts">
import { computed } from 'vue'
import type { Heartbeat } from '@/shared/types'

const props = defineProps<{
  heartbeats: Heartbeat[]
  monitorName: string
  monitorType: string
}>()

// 直近100件を新しい順に表示
const logs = computed(() =>
  [...props.heartbeats].sort((a, b) => b.time - a.time).slice(0, 100)
)

function formatTime(ts: number): string {
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
</script>

<template>
  <div class="h-full flex flex-col">
    <div class="flex items-center gap-2 mb-3">
      <span class="text-xs font-mono text-gray-500 uppercase tracking-widest">Probe Log</span>
      <span class="text-xs text-gray-600">{{ monitorName }}</span>
      <span class="text-xs px-1.5 py-0.5 rounded bg-gray-800 text-gray-500 uppercase">{{ monitorType }}</span>
    </div>

    <div v-if="logs.length === 0" class="flex-1 flex items-center justify-center text-gray-600 text-sm">
      まだデータがありません
    </div>

    <div v-else class="flex-1 overflow-y-auto space-y-px font-mono text-xs">
      <div
        v-for="hb in logs"
        :key="hb.id"
        class="flex items-center gap-3 px-3 py-1.5 rounded"
        :class="hb.status === 1 ? 'bg-gray-900/60' : 'bg-red-950/40'"
      >
        <!-- ステータス -->
        <span
          class="shrink-0 w-12 text-center font-semibold"
          :class="hb.status === 1 ? 'text-green-400' : 'text-red-400'"
        >
          {{ hb.status === 1 ? 'UP' : 'DOWN' }}
        </span>

        <!-- 時刻 -->
        <span class="shrink-0 text-gray-500">{{ formatTime(hb.time) }}</span>

        <!-- レスポンスタイム -->
        <span class="shrink-0 w-16 text-right" :class="hb.status === 1 ? 'text-gray-400' : 'text-red-500'">
          {{ hb.status === 1 ? `${hb.ping_ms}ms` : '—' }}
        </span>

        <!-- メッセージ -->
        <span class="truncate text-gray-600">{{ hb.message }}</span>
      </div>
    </div>
  </div>
</template>
