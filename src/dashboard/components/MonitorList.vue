<script setup lang="ts">
import { ref } from 'vue'
import { useMonitors } from '../composables/useMonitors'
import MonitorCard from './MonitorCard.vue'
import AddMonitorModal from './AddMonitorModal.vue'

const { monitors, loading, addMonitor, toggleActive, deleteMonitor } = useMonitors()
const showAddModal = ref(false)
</script>

<template>
  <div class="space-y-4">
    <div class="flex justify-between items-center">
      <p v-if="!loading && monitors.length === 0" class="text-gray-500 text-sm">
        監視対象がありません。最初の監視を追加してください。
      </p>
      <div v-else />
      <button
        class="px-4 py-2 bg-green-600 hover:bg-green-500 text-white rounded-lg text-sm font-medium transition"
        @click="showAddModal = true"
      >
        + 監視を追加
      </button>
    </div>

    <div v-if="loading" class="text-gray-500 text-sm">読み込み中...</div>

    <div v-else class="space-y-4">
      <MonitorCard
        v-for="monitor in monitors"
        :key="monitor.id"
        :monitor="monitor"
        @toggle="toggleActive"
        @delete="deleteMonitor"
      />
    </div>

    <AddMonitorModal
      v-if="showAddModal"
      @add="addMonitor"
      @close="showAddModal = false"
    />
  </div>
</template>
