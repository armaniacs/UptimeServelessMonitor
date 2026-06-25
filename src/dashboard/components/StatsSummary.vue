<script setup lang="ts">
import type { MonitorStats } from '../stats-logic'

defineProps<{ stats: MonitorStats }>()

function fmt(v: number | null, unit: string): string {
  if (v === null) return '—'
  return `${unit === '%' ? v.toFixed(1) : v}${unit}`
}
</script>

<template>
  <div class="grid grid-cols-5 gap-1 mb-3">
    <div class="flex flex-col items-center bg-gray-800/60 rounded-lg px-1 py-2">
      <span class="text-gray-500 text-[10px] leading-tight text-center">現在<br/>Ping</span>
      <span class="text-white text-xs font-mono font-semibold mt-1">{{ fmt(stats.currentPing, 'ms') }}</span>
    </div>
    <div class="flex flex-col items-center bg-gray-800/60 rounded-lg px-1 py-2">
      <span class="text-gray-500 text-[10px] leading-tight text-center">平均<br/>24h</span>
      <span class="text-white text-xs font-mono font-semibold mt-1">{{ fmt(stats.avgPing24h, 'ms') }}</span>
    </div>
    <div class="flex flex-col items-center bg-gray-800/60 rounded-lg px-1 py-2">
      <span class="text-gray-500 text-[10px] leading-tight text-center">稼働率<br/>24h</span>
      <span
        class="text-xs font-mono font-semibold mt-1"
        :class="stats.uptime24h === null ? 'text-white' : stats.uptime24h >= 99 ? 'text-green-400' : stats.uptime24h >= 90 ? 'text-yellow-400' : 'text-red-400'"
      >{{ fmt(stats.uptime24h, '%') }}</span>
    </div>
    <div class="flex flex-col items-center bg-gray-800/60 rounded-lg px-1 py-2">
      <span class="text-gray-500 text-[10px] leading-tight text-center">稼働率<br/>30d</span>
      <span
        class="text-xs font-mono font-semibold mt-1"
        :class="stats.uptime30d === null ? 'text-white' : stats.uptime30d >= 99 ? 'text-green-400' : stats.uptime30d >= 90 ? 'text-yellow-400' : 'text-red-400'"
      >{{ fmt(stats.uptime30d, '%') }}</span>
    </div>
    <div class="flex flex-col items-center bg-gray-800/60 rounded-lg px-1 py-2">
      <span class="text-gray-500 text-[10px] leading-tight text-center">稼働率<br/>90d</span>
      <span
        class="text-xs font-mono font-semibold mt-1"
        :class="stats.uptime90d === null ? 'text-white' : stats.uptime90d >= 99 ? 'text-green-400' : stats.uptime90d >= 90 ? 'text-yellow-400' : 'text-red-400'"
      >{{ fmt(stats.uptime90d, '%') }}</span>
    </div>
  </div>
</template>
