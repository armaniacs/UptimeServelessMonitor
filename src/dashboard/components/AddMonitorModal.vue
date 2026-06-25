<script setup lang="ts">
import { ref, computed } from 'vue'
import type { Monitor, MonitorType } from '@/shared/types'

const props = defineProps<{
  initial?: Monitor
}>()

const emit = defineEmits<{
  add: [monitor: Omit<Monitor, 'id'>]
  update: [id: number, changes: Partial<Monitor>]
  close: []
}>()

const isEdit = computed(() => !!props.initial?.id)

const name = ref(props.initial?.name ?? '')
const type = ref<MonitorType>(props.initial?.type ?? 'http')
const url = ref(props.initial?.url ?? '')
const interval = ref(props.initial?.interval_sec ?? 60)
const hashMode = ref<'path' | 'fqdn' | 'domain'>(props.initial?.hash_mode ?? 'path')
const maxResponseMs = ref(props.initial?.max_response_ms ?? 0)
const error = ref('')

const placeholder = computed(() => {
  if (type.value === 'dns') return 'example.com'
  if (type.value === 'tcp') return 'example.com:5432'
  return 'https://example.com'
})

function submit() {
  error.value = ''
  if (!name.value.trim() || !url.value.trim()) {
    error.value = '表示名とURLは必須です'
    return
  }
  const data: Omit<Monitor, 'id'> = {
    name: name.value.trim(),
    type: type.value,
    url: url.value.trim(),
    hash_mode: hashMode.value,
    interval_sec: interval.value,
    max_response_ms: maxResponseMs.value,
    active: props.initial?.active ?? true,
  }
  if (isEdit.value) {
    emit('update', props.initial!.id!, data)
  } else {
    emit('add', data)
  }
  emit('close')
}
</script>

<template>
  <div
    class="fixed inset-0 bg-black/60 flex items-center justify-center z-50"
    @click.self="emit('close')"
  >
    <div class="bg-gray-900 rounded-xl p-6 w-full max-w-md space-y-4">
      <h2 class="text-lg font-semibold text-white">{{ isEdit ? '監視を編集' : '監視を追加' }}</h2>

      <div class="space-y-3">
        <input
          v-model="name"
          placeholder="表示名"
          class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
        />

        <div class="flex gap-2 flex-wrap">
          <button
            v-for="t in (['http', 'dns', 'tcp'] as MonitorType[])"
            :key="t"
            class="flex-1 py-2 rounded-lg text-sm font-medium transition"
            :class="type === t ? 'bg-green-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-white'"
            @click="type = t"
          >
            {{ t.toUpperCase() }}
          </button>
        </div>

        <input
          v-model="url"
          :placeholder="placeholder"
          class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
        />
        <div class="flex gap-2 items-center">
          <label class="text-sm text-gray-400 w-24">間隔 (秒)</label>
          <input
            v-model.number="interval"
            type="number"
            min="60"
            step="60"
            class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
          />
        </div>
        <div class="flex gap-2 items-center">
          <label class="text-sm text-gray-400 w-24">ハッシュ粒度</label>
          <select
            v-model="hashMode"
            class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none"
          >
            <option value="path">path (フルURL)</option>
            <option value="fqdn">fqdn (ホスト名)</option>
            <option value="domain">domain (ドメイン)</option>
          </select>
        </div>
        <div class="flex gap-2 items-center">
          <label class="text-sm text-gray-400 w-24">最大応答 (ms)</label>
          <input
            v-model.number="maxResponseMs"
            type="number"
            min="0"
            step="100"
            placeholder="0 = 無制限"
            class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
          />
        </div>
        <p v-if="error" class="text-red-400 text-xs">{{ error }}</p>
      </div>

      <div class="flex gap-2 justify-end">
        <button
          class="px-4 py-2 rounded-lg text-sm text-gray-400 hover:text-white transition"
          @click="emit('close')"
        >
          キャンセル
        </button>
        <button
          class="px-4 py-2 rounded-lg text-sm bg-green-600 text-white hover:bg-green-500 transition"
          @click="submit"
        >
          {{ isEdit ? '保存' : '追加' }}
        </button>
      </div>
    </div>
  </div>
</template>
