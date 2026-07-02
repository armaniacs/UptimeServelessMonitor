<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import type { Monitor, Maintenance, AppSettings } from '@/shared/types'
import { DEFAULT_SETTINGS } from '@/shared/types'
import { sqliteClient as db } from '@/db/sqlite-client'
import { useMonitors } from '../composables/useMonitors'
import { useHeartbeats } from '../composables/useHeartbeats'
import { filterByTag, collectAllTags } from '@/shared/tag-filter'
import { isInMaintenance } from '@/background/maintenance'
import { t } from '@/shared/i18n'
import MonitorCard from './MonitorCard.vue'
import AddMonitorModal from './AddMonitorModal.vue'
import ProbeLog from './ProbeLog.vue'

const { monitors, loading, addMonitor, updateMonitor, toggleActive, deleteMonitor } = useMonitors()
const showAddModal = ref(false)
const editingMonitor = ref<Monitor | null>(null)
const selectedId = ref<number | null>(null)
const activeTag = ref<string | null>(null)
const maintenances = ref<Maintenance[]>([])
const settings = ref<AppSettings>({ ...DEFAULT_SETTINGS })
let maintenanceTimer: ReturnType<typeof setInterval> | null = null

async function loadMaintenances() {
  maintenances.value = await db.maintenancesGetAll()
}

onMounted(() => {
  void loadMaintenances()
  maintenanceTimer = setInterval(() => void loadMaintenances(), 10_000)
  // 設定を読み込む
  chrome.storage.local.get('settings', result => {
    const s = result['settings'] as AppSettings | undefined
    if (s) settings.value = { ...DEFAULT_SETTINGS, ...s }
  })
})

onUnmounted(() => {
  if (maintenanceTimer != null) clearInterval(maintenanceTimer)
})

const now = ref(Date.now())
setInterval(() => { now.value = Date.now() }, 60_000)

function isMonitorInMaintenance(monitor: Monitor): boolean {
  return maintenances.value.some(m => isInMaintenance(m, monitor.id!, now.value))
}

const allTags = computed(() => collectAllTags(monitors.value))
const filteredMonitors = computed(() => filterByTag(monitors.value, activeTag.value))

const selectedMonitor = computed(() =>
  filteredMonitors.value.find(m => m.id === selectedId.value) ?? null
)

watch(activeTag, () => {
  selectedId.value = null
})

function onSelect(id: number) {
  selectedId.value = selectedId.value === id ? null : id
}

function onDelete(id: number) {
  if (selectedId.value === id) selectedId.value = null
  deleteMonitor(id)
}

function onEdit(id: number) {
  editingMonitor.value = monitors.value.find(m => m.id === id) ?? null
}

async function onUpdate(id: number, changes: Partial<Monitor>) {
  await updateMonitor(id, changes)
  chrome.runtime.sendMessage({ type: 'run-now' }).catch(() => {})
}

// ProbeLog 用 heartbeats（選択中モニターのみ、選択変化にリアクティブ）
const selectedIdRef = computed(() => selectedId.value ?? -1)
const { heartbeats: selectedHeartbeats } = useHeartbeats(selectedIdRef)
</script>

<template>
  <div class="flex gap-6 items-start">
    <!-- 左カラム: モニター一覧 -->
    <div class="flex-1 min-w-0 space-y-3">
      <div class="flex justify-between items-center">
        <p v-if="!loading && monitors.length === 0" class="text-gray-500 text-sm">
          {{ t('monitorList_empty') }}
        </p>
        <div v-else />
        <button
          class="px-4 py-2 bg-green-600 hover:bg-green-500 text-white rounded-lg text-sm font-medium transition shrink-0"
          @click="showAddModal = true"
        >
          {{ t('monitorList_addMonitor') }}
        </button>
      </div>

      <div v-if="allTags.length > 0" class="flex flex-wrap gap-2 mb-4">
        <button
          class="text-xs px-3 py-1 rounded-full transition"
          :class="activeTag === null ? 'bg-green-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-white'"
          @click="activeTag = null"
        >{{ t('common_all') }}</button>
        <button
          v-for="tag in allTags"
          :key="tag"
          class="text-xs px-3 py-1 rounded-full transition"
          :class="activeTag === tag ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-white'"
          @click="activeTag = activeTag === tag ? null : tag"
        >{{ tag }}</button>
      </div>

      <div v-if="loading" class="text-gray-500 text-sm">{{ t('common_loading') }}</div>

      <div v-else class="space-y-3">
        <MonitorCard
          v-for="monitor in filteredMonitors"
          :key="monitor.id"
          :monitor="monitor"
          :selected="monitor.id === selectedId"
          :in-maintenance="isMonitorInMaintenance(monitor)"
          :line-width="settings.chart_line_width"
          @select="onSelect"
          @toggle="toggleActive"
          @delete="onDelete"
          @edit="onEdit"
        />
      </div>
    </div>

    <!-- 右カラム: Probe Log -->
    <div
      v-if="selectedMonitor"
      class="w-80 shrink-0 bg-gray-900 rounded-xl p-4 h-[560px] sticky top-6"
    >
      <ProbeLog
        :heartbeats="selectedHeartbeats"
        :monitor-name="selectedMonitor.name"
        :monitor-type="selectedMonitor.type"
        :line-width="settings.chart_line_width"
      />
    </div>
    <div
      v-else-if="!loading && monitors.length > 0"
      class="w-80 shrink-0 bg-gray-900/40 rounded-xl p-4 h-[480px] sticky top-6
             flex items-center justify-center border border-dashed border-gray-800 h-[560px]"
    >
      <p class="text-xs text-gray-600 text-center">{{ t('monitorList_probeLogPlaceholder') }}</p>
    </div>
  </div>

  <AddMonitorModal
    v-if="showAddModal"
    @add="addMonitor"
    @close="showAddModal = false"
  />
  <AddMonitorModal
    v-if="editingMonitor"
    :initial="editingMonitor"
    @update="onUpdate"
    @close="editingMonitor = null"
  />
</template>
