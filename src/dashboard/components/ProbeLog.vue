<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Heartbeat } from '@/shared/types'
import { computeStats } from '../stats-logic'
import { t } from '@/shared/i18n'
import StatsSummary from './StatsSummary.vue'
import ResponseTimeChart from './ResponseTimeChart.vue'

const props = defineProps<{
  heartbeats: Heartbeat[]
  monitorName: string
  monitorType: string
  lineWidth?: 1 | 3 | 5
}>()

const stats = computed(() => computeStats(props.heartbeats))

type Tab = 'chart' | 'log'
const activeTab = ref<Tab>('chart')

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
    <!-- ヘッダー -->
    <div class="flex items-center gap-2 mb-3">
      <span class="text-xs text-gray-600">{{ monitorName }}</span>
      <span class="text-xs px-1.5 py-0.5 rounded bg-gray-800 text-gray-500 uppercase">{{ monitorType }}</span>
    </div>

    <!-- 統計サマリー -->
    <StatsSummary :stats="stats" />

    <!-- タブ切り替え -->
    <div class="flex gap-1 mb-3">
      <button
        class="flex-1 py-1 text-xs rounded transition"
        :class="activeTab === 'chart' ? 'bg-gray-700 text-white' : 'text-gray-500 hover:text-gray-300'"
        @click="activeTab = 'chart'"
      >{{ t('probeLog_responseTimeTab') }}</button>
      <button
        class="flex-1 py-1 text-xs rounded transition"
        :class="activeTab === 'log' ? 'bg-gray-700 text-white' : 'text-gray-500 hover:text-gray-300'"
        @click="activeTab = 'log'"
      >{{ t('probeLog_logTab') }}</button>
    </div>

    <!-- チャートタブ -->
    <div v-if="activeTab === 'chart'" class="flex-1 min-h-0">
      <ResponseTimeChart :heartbeats="heartbeats" :tall="true" :line-width="props.lineWidth" />
    </div>

    <!-- ログタブ -->
    <template v-else>
      <div v-if="logs.length === 0" class="flex-1 flex items-center justify-center text-gray-600 text-sm">
        {{ t('probeLog_noData') }}
      </div>
      <div v-else class="flex-1 overflow-y-auto space-y-px font-mono text-xs">
        <div
          v-for="hb in logs"
          :key="hb.id"
          class="flex items-center gap-3 px-3 py-1.5 rounded"
          :class="hb.status === 1 ? 'bg-gray-900/60' : 'bg-red-950/40'"
        >
          <span
            class="shrink-0 w-12 text-center font-semibold"
            :class="hb.status === 1 ? 'text-green-400' : 'text-red-400'"
          >{{ hb.status === 1 ? 'UP' : 'DOWN' }}</span>
          <span class="shrink-0 text-gray-500">{{ formatTime(hb.time) }}</span>
          <span class="shrink-0 w-16 text-right" :class="hb.status === 1 ? 'text-gray-400' : 'text-red-500'">
            {{ hb.status === 1 ? `${hb.ping_ms}ms` : '—' }}
          </span>
          <span class="truncate text-gray-600">{{ hb.message }}</span>
        </div>
      </div>
    </template>
  </div>
</template>
