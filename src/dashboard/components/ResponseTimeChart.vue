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

Chart.register(LineController, LineElement, PointElement, LinearScale, TimeScale, Tooltip, Filler)

const props = defineProps<{
  heartbeats: Heartbeat[]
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
        },
      ],
    },
    options: {
      responsive: true,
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
      plugins: { legend: { display: false } },
    },
  })
}

onMounted(buildChart)
watch(() => props.heartbeats, buildChart, { deep: false })
</script>

<template>
  <div class="mt-3">
    <canvas v-if="heartbeats.some(h => h.status === 1)" ref="canvasRef" height="100" />
    <p v-else class="text-xs text-gray-600 text-center py-4">計測データなし</p>
  </div>
</template>
