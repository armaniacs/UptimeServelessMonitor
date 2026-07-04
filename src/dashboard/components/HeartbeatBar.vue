<script setup lang="ts">
import { computed } from 'vue'
import type { Heartbeat } from '@/shared/types'
import { computeSlots, computeUptime } from '../heartbeat-bar-logic'
import { t } from '@/shared/i18n'

const props = defineProps<{
  heartbeats: Heartbeat[]
}>()

const slots = computed(() => computeSlots(props.heartbeats, 90))
const uptime = computed(() => computeUptime(slots.value))
</script>

<template>
  <div class="space-y-1">
    <div class="flex gap-px">
      <div
        v-for="(slot, i) in slots"
        :key="i"
        class="h-8 flex-1 rounded-sm min-w-0"
        :class="{
          'bg-green-500': slot === 'up',
          'bg-red-500': slot === 'down',
          'bg-gray-700': slot === 'empty',
        }"
        :title="slot"
      />
    </div>
    <div class="flex justify-between text-xs text-gray-500">
      <span>{{ t('heartbeatBar_daysAgo') }}</span>
      <span v-if="uptime !== null" class="text-gray-400">{{ uptime }}{{ t('heartbeatBar_uptime') }}</span>
      <span>{{ t('heartbeatBar_today') }}</span>
    </div>
  </div>
</template>
