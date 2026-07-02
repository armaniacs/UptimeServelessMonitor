<script setup lang="ts">
import { ref, computed } from 'vue'
import type { Monitor, MonitorType } from '@/shared/types'
import { t } from '@/shared/i18n'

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
const keyword = ref(props.initial?.keyword ?? '')
const keywordAbsent = ref(props.initial?.keyword_absent ?? false)
const jsonPath = ref(props.initial?.json_path ?? '$.status')
const expectedValue = ref(props.initial?.expected_value ?? '')
const tagInput = ref('')
const tags = ref<string[]>([...(props.initial?.tags ?? [])])
const pushToken = ref(props.initial?.push_token ?? crypto.randomUUID())
const error = ref('')

const placeholder = computed(() => {
  if (type.value === 'push') return ''
  if (type.value === 'dns') return t('addMonitor_urlPlaceholder_dns')
  if (type.value === 'http-port') return t('addMonitor_urlPlaceholder_httpPort')
  if (type.value === 'websocket') return t('addMonitor_urlPlaceholder_websocket')
  return t('addMonitor_urlPlaceholder_http')
})

function addTag() {
  const t = tagInput.value.trim()
  if (t && !tags.value.includes(t)) {
    tags.value.push(t)
  }
  tagInput.value = ''
}

function removeTag(tag: string) {
  tags.value = tags.value.filter(t => t !== tag)
}

const typeDesc = computed<Record<string, string>>(() => ({
  http: t('addMonitor_typeDesc_http'),
  dns: t('addMonitor_typeDesc_dns'),
  'http-port': t('addMonitor_typeDesc_httpPort'),
  websocket: t('addMonitor_typeDesc_websocket'),
  keyword: t('addMonitor_typeDesc_keyword'),
  json_query: t('addMonitor_typeDesc_jsonQuery'),
  push: t('addMonitor_typeDesc_push'),
}))

function submit() {
  error.value = ''
  if (!name.value.trim()) {
    error.value = t('addMonitor_error_nameRequired')
    return
  }
  if (type.value !== 'push' && !url.value.trim()) {
    error.value = t('addMonitor_error_urlRequired')
    return
  }
  if (type.value === 'http-port' && url.value.includes('/')) {
    error.value = t('addMonitor_error_httpPortNoPath')
    return
  }
  if (type.value === 'keyword' && !keyword.value.trim()) {
    error.value = t('addMonitor_error_keywordRequired')
    return
  }
  if (type.value === 'json_query' && (!jsonPath.value.trim() || !expectedValue.value.trim())) {
    error.value = t('addMonitor_error_jsonRequired')
    return
  }
  const data: Omit<Monitor, 'id'> = {
    name: name.value.trim(),
    type: type.value,
    url: url.value.trim(),
    hash_mode: hashMode.value,
    interval_sec: interval.value,
    max_response_ms: maxResponseMs.value,
    keyword: keyword.value || undefined,
    keyword_absent: keywordAbsent.value,
    json_path: jsonPath.value || undefined,
    expected_value: expectedValue.value || undefined,
    tags: tags.value.length > 0 ? tags.value : undefined,
    push_token: type.value === 'push' ? pushToken.value : undefined,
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
      <h2 class="text-lg font-semibold text-white">{{ isEdit ? t('addMonitor_title_edit') : t('addMonitor_title_add') }}</h2>

      <div class="space-y-3">
        <label for="monitor-name" class="sr-only">{{ t('addMonitor_nameLabel') }}</label>
        <input
          id="monitor-name"
          v-model="name"
          :placeholder="t('addMonitor_namePlaceholder')"
          class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
        />

        <div class="flex gap-2 flex-wrap" role="radiogroup" :aria-label="t('addMonitor_typeLabel')">
          <button
            v-for="t in (['http', 'dns', 'http-port', 'websocket', 'keyword', 'json_query', 'push'] as MonitorType[])"
            :key="t"
            role="radio"
            :aria-checked="type === t"
            class="flex-1 py-2 rounded-lg text-sm font-medium transition"
            :class="type === t ? 'bg-green-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-white'"
            @click="type = t"
          >
            {{ t.toUpperCase() }}
          </button>
        </div>

        <p class="text-xs text-gray-500">{{ typeDesc[type] }}</p>

        <label for="monitor-url" class="sr-only">URL</label>
        <input
          id="monitor-url"
          v-if="type !== 'push'"
          v-model="url"
          :placeholder="placeholder"
          class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
        />

        <!-- push 固有フィールド -->
        <template v-if="type === 'push'">
          <div class="bg-gray-800 rounded-lg p-3 space-y-2">
            <p class="text-xs text-gray-400">{{ t('addMonitor_pushTokenLabel') }}</p>
            <div class="flex gap-2 items-center">
              <code class="flex-1 text-green-400 text-xs font-mono break-all">{{ pushToken }}</code>
              <button
                class="text-xs text-gray-400 hover:text-white px-2 py-1 bg-gray-700 rounded"
                @click="navigator.clipboard.writeText(pushToken)"
              >{{ t('common_copy') }}</button>
            </div>
            <p class="text-xs text-gray-500">
              {{ t('addMonitor_pushTokenExample') }}: <code>chrome.runtime.sendMessage('{{ chrome.runtime.id }}', &#123; type: 'push', token: '{{ pushToken }}' &#125;)</code>
            </p>
          </div>
        </template>

        <!-- keyword 固有フィールド -->
        <template v-if="type === 'keyword'">
          <label for="monitor-keyword" class="sr-only">{{ t('addMonitor_keywordLabel') }}</label>
          <input
            id="monitor-keyword"
            v-model="keyword"
            :placeholder="t('addMonitor_keywordLabel')"
          />
          <label class="flex items-center gap-2 text-sm text-gray-400 cursor-pointer">
            <input v-model="keywordAbsent" type="checkbox" />
            {{ t('addMonitor_keywordAbsentLabel') }}
          </label>
        </template>

        <!-- json_query 固有フィールド -->
        <template v-if="type === 'json_query'">
          <label for="monitor-json-path" class="sr-only">{{ t('addMonitor_jsonPathLabel') }}</label>
          <input
            id="monitor-json-path"
            v-model="jsonPath"
            :placeholder="t('addMonitor_jsonPathPlaceholder')"
          />
          <label for="monitor-expected-value" class="sr-only">{{ t('addMonitor_expectedValueLabel') }}</label>
          <input
            id="monitor-expected-value"
            v-model="expectedValue"
            :placeholder="t('addMonitor_expectedValuePlaceholder')"
          />
        </template>
        <div class="space-y-2">
          <div class="flex gap-2">
            <label for="monitor-tags" class="sr-only">{{ t('addMonitor_tagsLabel') }}</label>
            <input
              id="monitor-tags"
              v-model="tagInput"
              :placeholder="t('addMonitor_tagsPlaceholder')"
              class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
              @keydown.enter.prevent="addTag"
            />
            <button
              class="px-3 py-2 bg-gray-700 text-white rounded-lg text-sm hover:bg-gray-600"
              @click="addTag"
            >{{ t('common_add') }}</button>
          </div>
          <div class="flex flex-wrap gap-1">
            <span
              v-for="tag in tags"
              :key="tag"
              class="inline-flex items-center gap-1 bg-blue-900 text-blue-200 text-xs px-2 py-1 rounded-full"
            >
              {{ tag }}
              <button class="hover:text-white" @click="removeTag(tag)">✕</button>
            </span>
          </div>
        </div>

        <div class="flex gap-2 items-center">
          <label for="monitor-interval" class="text-sm text-gray-400 w-24">{{ t('addMonitor_intervalLabel') }}</label>
          <input
            id="monitor-interval"
            v-model.number="interval"
            type="number"
            min="60"
            step="60"
          />
        </div>
        <div class="flex gap-2 items-center">
          <label for="monitor-hash-mode" class="text-sm text-gray-400 w-24">{{ t('addMonitor_hashModeLabel') }}</label>
          <select
            id="monitor-hash-mode"
            v-model="hashMode"
          >
            <option value="path">{{ t('addMonitor_hashMode_path') }}</option>
            <option value="fqdn">{{ t('addMonitor_hashMode_fqdn') }}</option>
            <option value="domain">{{ t('addMonitor_hashMode_domain') }}</option>
          </select>
        </div>
        <div class="flex gap-2 items-center">
          <label for="monitor-max-response" class="text-sm text-gray-400 w-24">{{ t('addMonitor_maxResponseLabel') }}</label>
          <input
            id="monitor-max-response"
            v-model.number="maxResponseMs"
            type="number"
            min="0"
            step="100"
            :placeholder="t('addMonitor_maxResponsePlaceholder')"
          />
        </div>
        <div class="flex gap-2 items-center">
          <label for="monitor-hash-mode" class="text-sm text-gray-400 w-24">ハッシュ粒度</label>
          <select
            id="monitor-hash-mode"
            v-model="hashMode"
            class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none"
          >
            <option value="path">path (フルURL)</option>
            <option value="fqdn">fqdn (ホスト名)</option>
            <option value="domain">domain (ドメイン)</option>
          </select>
        </div>
        <div class="flex gap-2 items-center">
          <label for="monitor-max-response" class="text-sm text-gray-400 w-24">最大応答 (ms)</label>
          <input
            id="monitor-max-response"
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
          {{ t('common_cancel') }}
        </button>
        <button
          class="px-4 py-2 rounded-lg text-sm bg-green-600 text-white hover:bg-green-500 transition"
          @click="submit"
        >
          {{ isEdit ? t('common_save') : t('common_add') }}
        </button>
      </div>
    </div>
  </div>
</template>
