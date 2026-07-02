<script setup lang="ts">
import { computed } from 'vue'
import type { Monitor } from '@/shared/types'
import { useHeartbeats } from '../composables/useHeartbeats'
import { t } from '@/shared/i18n'
import HeartbeatBar from './HeartbeatBar.vue'
import ResponseTimeChart from './ResponseTimeChart.vue'

const props = defineProps<{
  monitor: Monitor
  selected?: boolean
  inMaintenance?: boolean
  lineWidth?: 1 | 3 | 5
}>()

const emit = defineEmits<{
  toggle: [id: number, active: boolean]
  delete: [id: number]
  select: [id: number]
  edit: [id: number]
}>()

const { heartbeats } = useHeartbeats(props.monitor.id!)

const latestHeartbeat = computed(() => {
  if (heartbeats.value.length === 0) return null
  return heartbeats.value[heartbeats.value.length - 1]
})

const latestStatus = computed(() => latestHeartbeat.value?.status ?? null)
const latestPing = computed(() =>
  latestHeartbeat.value?.status === 1 ? latestHeartbeat.value.ping_ms : null
)
</script>

<template>
  <div
    class="rounded-xl p-5 cursor-pointer transition-colors"
    :class="selected ? 'bg-gray-800 ring-1 ring-gray-600' : 'bg-gray-900 hover:bg-gray-850'"
    @click="emit('select', monitor.id!)"
  >
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-3">
        <span
          class="w-3 h-3 rounded-full shrink-0"
          :class="{
            'bg-green-500': latestStatus === 1,
            'bg-red-500': latestStatus === 0,
            'bg-gray-600': latestStatus === null,
          }"
        />
        <span
          v-if="inMaintenance"
          class="text-xs text-yellow-500"
          :title="t('monitorCard_maintenanceTooltip')"
        >
          🔧
        </span>
        <div class="min-w-0">
          <h3 class="font-semibold text-white cursor-pointer hover:text-blue-400 transition" @click.stop="emit('edit', monitor.id!)">{{ monitor.name }}</h3>
          <p v-if="monitor.type !== 'push'" class="text-xs text-gray-500 truncate max-w-xs cursor-pointer hover:text-blue-400 transition" @click.stop="emit('edit', monitor.id!)">{{ monitor.url }}</p>
          <div v-if="(monitor.tags ?? []).length > 0" class="flex flex-wrap gap-1 mt-1">
            <span
              v-for="tag in monitor.tags ?? []"
              :key="tag"
              class="text-xs bg-blue-900 text-blue-300 px-2 py-0.5 rounded-full"
            >{{ tag }}</span>
          </div>
        </div>
      </div>

      <div class="flex items-center gap-3 shrink-0" @click.stop>
        <span v-if="latestPing !== null" class="text-sm text-gray-400">{{ latestPing }}ms</span>
        <span class="text-xs px-2 py-0.5 rounded bg-gray-800 text-gray-400 uppercase">
          {{ monitor.type }}
        </span>

        <label class="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            class="sr-only peer"
            :checked="monitor.active"
            @change="emit('toggle', monitor.id!, !monitor.active)"
          />
          <div
            class="w-9 h-5 bg-gray-700 rounded-full peer peer-checked:bg-green-600
                   after:content-[''] after:absolute after:top-0.5 after:left-0.5
                   after:bg-white after:rounded-full after:h-4 after:w-4
                   after:transition-all peer-checked:after:translate-x-4"
          />
        </label>

        <button
          class="text-gray-600 hover:text-blue-400 transition text-sm"
          :title="t('monitorCard_editTooltip')"
          @click="emit('edit', monitor.id!)"
        >
          ✎
        </button>
        <button
          class="text-gray-600 hover:text-red-400 transition text-sm"
          :title="t('monitorCard_deleteTooltip')"
          @click="emit('delete', monitor.id!)"
        >
          ✕
        </button>
      </div>
    </div>

    <div class="mt-4">
      <HeartbeatBar :heartbeats="heartbeats" />
      <ResponseTimeChart :heartbeats="heartbeats" :line-width="props.lineWidth" />
    </div>
  </div>
</template>
