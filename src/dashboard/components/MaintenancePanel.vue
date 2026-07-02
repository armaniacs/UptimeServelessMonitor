<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { sqliteClient as db } from '@/db/sqlite-client'
import type { Maintenance, Monitor } from '@/shared/types'

const WEEKDAYS = [
  { label: '日', value: 0 },
  { label: '月', value: 1 },
  { label: '火', value: 2 },
  { label: '水', value: 3 },
  { label: '木', value: 4 },
  { label: '金', value: 5 },
  { label: '土', value: 6 },
]

const maintenances = ref<Maintenance[]>([])
const monitors = ref<Monitor[]>([])
const loading = ref(true)

const title = ref('')
const type = ref<'recurring' | 'once'>('recurring')
const selectedWeekdays = ref<number[]>([])
const startTime = ref('02:00')
const durationMinutes = ref(120)
const startAtStr = ref('')
const endAtStr = ref('')
const selectedMonitorIds = ref<number[]>([])
const targetAll = ref(true)
const error = ref('')

async function load() {
  try {
    maintenances.value = await db.maintenancesGetAll()
    monitors.value = await db.monitorsGetAll()
  } catch (err) {
    console.error('[USM dashboard] failed to load maintenance data', err)
  } finally {
    loading.value = false
  }
}

onMounted(load)

const selectedMonitorIdsComputed = computed(() =>
  targetAll.value ? [] : selectedMonitorIds.value
)

function toggleWeekday(value: number) {
  if (selectedWeekdays.value.includes(value)) {
    selectedWeekdays.value = selectedWeekdays.value.filter(v => v !== value)
  } else {
    selectedWeekdays.value.push(value)
  }
}

function formatDatetimeLocal(ms: number): string {
  const d = new Date(ms)
  const pad = (n: number) => n.toString().padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function resetForm() {
  title.value = ''
  type.value = 'recurring'
  selectedWeekdays.value = []
  startTime.value = '02:00'
  durationMinutes.value = 120
  startAtStr.value = ''
  endAtStr.value = ''
  selectedMonitorIds.value = []
  targetAll.value = true
  error.value = ''
}

function emitMaintenancesChanged() {
  window.dispatchEvent(new CustomEvent('usm-maintenances-changed'))
}

async function addMaintenance() {
  error.value = ''
  if (!title.value.trim()) {
    error.value = 'タイトルは必須です'
    return
  }

  const monitor_ids = selectedMonitorIdsComputed.value

  let data: Omit<Maintenance, 'id'>
  if (type.value === 'recurring') {
    if (selectedWeekdays.value.length === 0) {
      error.value = '曜日を選択してください'
      return
    }
    if (!/^\d{2}:\d{2}$/.test(startTime.value)) {
      error.value = '開始時間は HH:MM 形式で入力してください'
      return
    }
    if (durationMinutes.value <= 0) {
      error.value = '継続時間は1分以上にしてください'
      return
    }
    data = {
      title: title.value.trim(),
      monitor_ids,
      type: 'recurring',
      weekdays: [...selectedWeekdays.value].sort(),
      start_time: startTime.value,
      duration_minutes: durationMinutes.value,
    }
  } else {
    if (!startAtStr.value || !endAtStr.value) {
      error.value = '開始日時と終了日時を入力してください'
      return
    }
    const startAt = new Date(startAtStr.value).getTime()
    const endAt = new Date(endAtStr.value).getTime()
    if (Number.isNaN(startAt) || Number.isNaN(endAt)) {
      error.value = '無効な日時です'
      return
    }
    if (endAt <= startAt) {
      error.value = '終了日時は開始日時より後にしてください'
      return
    }
    data = {
      title: title.value.trim(),
      monitor_ids,
      type: 'once',
      start_at: startAt,
      end_at: endAt,
    }
  }

  await db.maintenancesAdd(data)
  await load()
  emitMaintenancesChanged()
  resetForm()
}

async function removeMaintenance(id: number) {
  await db.maintenancesDelete(id)
  await load()
  emitMaintenancesChanged()
}

function formatMaintenance(m: Maintenance): string {
  if (m.type === 'once') {
    return `${m.title}: ${formatDatetimeLocal(m.start_at ?? 0)} 〜 ${formatDatetimeLocal(m.end_at ?? 0)}`
  }
  const days = m.weekdays?.map(d => WEEKDAYS.find(w => w.value === d)?.label ?? d).join('') ?? ''
  return `${m.title}: 毎週 ${days} ${m.start_time}〜（${m.duration_minutes}分）`
}

function formatTargets(m: Maintenance): string {
  if (m.monitor_ids.length === 0) return '対象: 全モニター'
  const names = m.monitor_ids
    .map(id => monitors.value.find(mon => mon.id === id)?.name ?? `#${id}`)
    .join(', ')
  return `対象: ${names}`
}
</script>

<template>
  <div class="space-y-6">
    <div class="space-y-4">
      <h3 class="text-sm font-medium text-gray-300">メンテナンス期間</h3>
      <p class="text-xs text-gray-500">
        メンテナンス期間中は DOWN 通知を抑制します。heartbeat の記録は通常通り行われます。
      </p>

      <label for="maintenance-title" class="sr-only">タイトル</label>
      <input
        id="maintenance-title"
        v-model="title"
        placeholder="タイトル（例: 週次メンテナンス）"
        class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
      />

      <div class="flex gap-2">
        <button
          v-for="t in (['recurring', 'once'] as const)"
          :key="t"
          class="flex-1 py-2 rounded-lg text-sm font-medium transition"
          :class="type === t ? 'bg-green-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-white'"
          @click="type = t"
        >
          {{ t === 'recurring' ? '繰り返し' : '単発' }}
        </button>
      </div>

      <!-- recurring -->
      <template v-if="type === 'recurring'">
        <div class="flex gap-1">
          <button
            v-for="w in WEEKDAYS"
            :key="w.value"
            class="w-8 h-8 rounded-lg text-xs font-medium transition"
            :class="selectedWeekdays.includes(w.value) ? 'bg-green-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-white'"
            @click="toggleWeekday(w.value)"
          >
            {{ w.label }}
          </button>
        </div>
        <div class="flex gap-2 items-center">
          <label for="maintenance-start-time" class="text-sm text-gray-400 w-24">開始時間</label>
          <input
            id="maintenance-start-time"
            v-model="startTime"
            type="time"
            class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
          />
        </div>
        <div class="flex gap-2 items-center">
          <label for="maintenance-duration" class="text-sm text-gray-400 w-24">継続時間</label>
          <input
            id="maintenance-duration"
            v-model.number="durationMinutes"
            type="number"
            min="1"
            step="10"
            class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
          />
          <span class="text-sm text-gray-400">分</span>
        </div>
      </template>

      <!-- once -->
      <template v-else>
        <div class="flex gap-2 items-center">
          <label for="maintenance-start-at" class="text-sm text-gray-400 w-24">開始日時</label>
          <input
            id="maintenance-start-at"
            v-model="startAtStr"
            type="datetime-local"
            class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
          />
        </div>
        <div class="flex gap-2 items-center">
          <label for="maintenance-end-at" class="text-sm text-gray-400 w-24">終了日時</label>
          <input
            id="maintenance-end-at"
            v-model="endAtStr"
            type="datetime-local"
            class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
          />
        </div>
      </template>

      <!-- 対象モニター -->
      <div class="space-y-2">
        <label class="flex items-center gap-2 text-sm text-gray-400 cursor-pointer">
          <input v-model="targetAll" type="radio" :value="true" class="accent-green-500" />
          全モニター対象
        </label>
        <label class="flex items-center gap-2 text-sm text-gray-400 cursor-pointer">
          <input v-model="targetAll" type="radio" :value="false" class="accent-green-500" />
          選択したモニターのみ
        </label>
        <div v-if="!targetAll" class="flex flex-wrap gap-2 pl-6">
          <label
            v-for="m in monitors"
            :key="m.id"
            class="flex items-center gap-1 text-sm text-gray-400 cursor-pointer"
          >
            <input
              v-model="selectedMonitorIds"
              type="checkbox"
              :value="m.id"
              class="accent-green-500"
            />
            {{ m.name }}
          </label>
        </div>
      </div>

      <p v-if="error" class="text-red-400 text-xs">{{ error }}</p>

      <button
        class="w-full py-2 bg-green-600 hover:bg-green-500 text-white rounded-lg text-sm font-medium transition"
        @click="addMaintenance"
      >
        メンテナンス期間を追加
      </button>
    </div>

    <!-- 一覧 -->
    <div v-if="!loading && maintenances.length > 0" class="space-y-2">
      <h4 class="text-xs font-medium text-gray-500 uppercase">登録済みメンテナンス</h4>
      <div
        v-for="m in maintenances"
        :key="m.id"
        class="bg-gray-800 rounded-lg p-3 text-sm"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="text-white font-medium truncate">{{ formatMaintenance(m) }}</p>
            <p class="text-xs text-gray-500">{{ formatTargets(m) }}</p>
          </div>
          <button
            class="text-gray-500 hover:text-red-400 transition shrink-0"
            title="削除"
            @click="removeMaintenance(m.id!)"
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
