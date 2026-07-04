<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import {
  Chart,
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  TimeScale,
  Tooltip,
  Filler,
} from 'chart.js'
import 'chartjs-adapter-date-fns'
import type { Heartbeat } from '@/shared/types'
import { buildChartData } from '../response-chart-logic'
import { t } from '@/shared/i18n'

Chart.register(LineController, LineElement, PointElement, LinearScale, TimeScale, Tooltip, Filler)

const props = defineProps<{
  heartbeats: Heartbeat[]
  tall?: boolean
  lineWidth?: 1 | 3 | 5
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
let chart: Chart | null = null

function buildChart() {
  if (!canvasRef.value) return
  if (chart) {
    chart.destroy()
    chart = null
  }

  const data = buildChartData(props.heartbeats)
  if (data.length === 0) return

  chart = new Chart(canvasRef.value, {
    type: 'line',
    data: {
      datasets: [
        {
          data,
          borderColor: '#22c55e',
          backgroundColor: 'rgba(34,197,94,0.1)',
          fill: true,
          tension: 0.3,
          pointRadius: 2,
          borderWidth: props.lineWidth ?? 3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: !props.tall,
      scales: {
        x: {
          type: 'time',
          ticks: { color: '#6b7280' },
          grid: { color: '#1f2937' },
        },
        y: {
          ticks: { color: '#6b7280' },
          grid: { color: '#1f2937' },
          title: { display: true, text: 'ms', color: '#6b7280' },
        },
      },
      animation: false,
      plugins: { legend: { display: false } },
    },
  })
}

onMounted(buildChart)
watch(() => [props.heartbeats, props.lineWidth], buildChart, { deep: false })
</script>

<template>
  <div class="mt-3 h-full">
    <canvas
      v-if="heartbeats.some(h => h.status === 1)"
      ref="canvasRef"
      :height="tall ? undefined : 100"
      :class="tall ? 'w-full h-full' : ''"
    />
    <p v-else class="text-xs text-gray-600 text-center py-4">{{ t('responseTimeChart_noData') }}</p>
  </div>
</template>
