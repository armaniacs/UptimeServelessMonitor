<script setup lang="ts">
import { ref, onMounted } from 'vue'
import type { AppSettings, UshConfig } from '@/shared/types'
import { DEFAULT_SETTINGS } from '@/shared/types'
import { buildExportJson } from '@/shared/export'
import { parseImportJson } from '@/shared/import'
import { t } from '@/shared/i18n'
import MaintenancePanel from './MaintenancePanel.vue'
import { sqliteClient as db } from '@/db/sqlite-client'

const emit = defineEmits<{ close: [] }>()

const settings = ref<AppSettings>({ ...DEFAULT_SETTINGS })
const ushEndpoint = ref('')
const ushApiKey = ref('')
const saved = ref(false)

onMounted(() => {
  chrome.storage.local.get('settings', result => {
    const s = result['settings'] as AppSettings | undefined
    if (s) {
      settings.value = { ...DEFAULT_SETTINGS, ...s }
      if (s.ush) {
        ushEndpoint.value = s.ush.endpoint
        ushApiKey.value = s.ush.api_key
      }
    }
  })
})

function save() {
  const toSave: AppSettings = {
    doh_enabled: settings.value.doh_enabled,
    doh_provider: settings.value.doh_provider,
    notify_re_alert_minutes: settings.value.notify_re_alert_minutes,
    notify_on_recovery: settings.value.notify_on_recovery,
    retention_mode: settings.value.retention_mode,
    chart_line_width: settings.value.chart_line_width,
  }
  if (ushEndpoint.value.trim() && ushApiKey.value.trim()) {
    toSave.ush = { endpoint: ushEndpoint.value.trim(), api_key: ushApiKey.value.trim() }
  }
  chrome.storage.local.set({ settings: toSave })
  saved.value = true
  setTimeout(() => { saved.value = false }, 2000)
}

async function exportForUsp() {
  const monitors = await db.monitorsGetAll()
  const ushConf: UshConfig | undefined =
    ushEndpoint.value.trim() && ushApiKey.value.trim()
      ? { endpoint: ushEndpoint.value.trim(), api_key: ushApiKey.value.trim() }
      : undefined
  const data = buildExportJson(monitors, ushConf)
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'usm-config.json'
  a.click()
  URL.revokeObjectURL(url)
}

async function importFromFile() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json'
  input.onchange = async () => {
    const file = input.files?.[0]
    if (!file) return
    const text = await file.text()
    let parsed: ReturnType<typeof parseImportJson>
    try {
      parsed = parseImportJson(text)
    } catch (e) {
      alert(t('settings_importError', [(e as Error).message]))
      return
    }
    await db.monitorsImport(parsed.monitors)
    if (parsed.ush && confirm(t('settings_importConfirmUsh'))) {
      const current = await new Promise<AppSettings>(r => chrome.storage.local.get('settings', d => r({ ...DEFAULT_SETTINGS, ...(d['settings'] ?? {}) })))
      chrome.storage.local.set({ settings: { ...current, ush: parsed.ush } })
    }
    chrome.runtime.sendMessage({ type: 'run-now' }).catch(() => {})
    alert(t('settings_importSuccess', [String(parsed.monitors.length)]))
  }
  input.click()
}

function openStatusPage() {
  const url = chrome.runtime.getURL('src/status/index.html')
  window.open(url, '_blank')
}

async function clearAllData() {
  if (!confirm(t('settings_dataDeletionConfirm'))) return
  await db.dbPurge()
  chrome.storage.local.clear()
  emit('close')
}
</script>

<template>
  <div class="bg-gray-900 rounded-xl p-6 space-y-6">
    <div class="flex items-center justify-between">
      <h2 class="text-lg font-semibold text-white">{{ t('settings_title') }}</h2>
      <button class="text-gray-400 hover:text-white transition" @click="emit('close')">✕</button>
    </div>

    <!-- DoH設定 -->
    <section class="space-y-3">
      <h3 class="text-sm font-medium text-gray-300">{{ t('settings_dohHeading') }}</h3>
      <div class="flex items-center gap-3">
        <label class="relative inline-flex items-center cursor-pointer">
          <input type="checkbox" class="sr-only peer" v-model="settings.doh_enabled" />
          <div
            class="w-9 h-5 bg-gray-700 rounded-full peer peer-checked:bg-green-600
                   after:content-[''] after:absolute after:top-0.5 after:left-0.5
                   after:bg-white after:rounded-full after:h-4 after:w-4
                   after:transition-all peer-checked:after:translate-x-4"
          />
        </label>
        <span class="text-sm text-gray-400">{{ t('settings_dohEnable') }}</span>
      </div>
      <input
        v-if="settings.doh_enabled"
        id="settings-doh-provider"
        v-model="settings.doh_provider"
        :aria-label="t('settings_dohProviderLabel')"
        :placeholder="t('settings_dohProviderPlaceholder')"
        class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
      />
    </section>

    <!-- 通知設定 -->
    <section class="space-y-3">
      <h3 class="text-sm font-medium text-gray-300">{{ t('settings_notificationHeading') }}</h3>
      <div class="flex gap-2 items-center">
        <label for="settings-realert-interval" class="text-sm text-gray-400 w-32 shrink-0">{{ t('settings_reAlertIntervalLabel') }}</label>
        <select
          id="settings-realert-interval"
          v-model.number="settings.notify_re_alert_minutes"
          class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none"
        >
          <option :value="0">{{ t('settings_reAlert_every') }}</option>
          <option :value="10">{{ t('settings_reAlert_10min') }}</option>
          <option :value="30">{{ t('settings_reAlert_30min') }}</option>
          <option :value="60">{{ t('settings_reAlert_1hour') }}</option>
          <option :value="360">{{ t('settings_reAlert_6hours') }}</option>
        </select>
      </div>
      <label class="flex items-center gap-2 text-sm text-gray-400 cursor-pointer">
        <input v-model="settings.notify_on_recovery" type="checkbox" class="accent-green-500" />
        {{ t('settings_notifyOnRecovery') }}
      </label>
    </section>

    <!-- グラフ設定 -->
    <section class="space-y-3">
      <h3 class="text-sm font-medium text-gray-300">{{ t('settings_graphHeading') }}</h3>
      <div class="flex gap-2 items-center">
        <label for="settings-chart-line-width" class="text-sm text-gray-400 w-32 shrink-0">{{ t('settings_chartLineWidthLabel') }}</label>
        <select
          id="settings-chart-line-width"
          v-model.number="settings.chart_line_width"
          class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none"
        >
          <option :value="1">{{ t('settings_chartLineWidth_thin') }}</option>
          <option :value="3">{{ t('settings_chartLineWidth_normal') }}</option>
          <option :value="5">{{ t('settings_chartLineWidth_bold') }}</option>
        </select>
      </div>
    </section>

    <!-- データ保持ポリシー -->
    <section class="space-y-3">
      <h3 class="text-sm font-medium text-gray-300">{{ t('settings_retentionHeading') }}</h3>
      <div class="space-y-2">
        <label class="flex items-start gap-3 text-sm text-gray-400 cursor-pointer">
          <input type="radio" value="extended" v-model="settings.retention_mode" class="mt-0.5 accent-green-500" />
          <span>
            <span class="text-white font-medium">{{ t('settings_retention_extended') }}</span>
            <span class="text-gray-500 ml-1">{{ t('settings_retention_extended_recommended') }}</span>
            <br />
            <span class="text-xs">{{ t('settings_retention_extended_desc') }}</span>
          </span>
        </label>
        <label class="flex items-start gap-3 text-sm text-gray-400 cursor-pointer">
          <input type="radio" value="compact" v-model="settings.retention_mode" class="mt-0.5 accent-green-500" />
          <span>
            <span class="text-white font-medium">{{ t('settings_retention_compact') }}</span>
            <br />
            <span class="text-xs">{{ t('settings_retention_compact_desc') }}</span>
          </span>
        </label>
      </div>
    </section>

    <!-- USH連携 -->
    <section class="space-y-3">
      <h3 class="text-sm font-medium text-gray-300">{{ t('settings_ushHeading') }}</h3>
      <input
        id="settings-ush-endpoint"
        v-model="ushEndpoint"
        :aria-label="t('settings_ushEndpointLabel')"
        :placeholder="t('settings_ushEndpointPlaceholder')"
        class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
      />
      <input
        id="settings-ush-api-key"
        v-model="ushApiKey"
        type="password"
        :aria-label="t('settings_ushApiKeyLabel')"
        :placeholder="t('settings_ushApiKeyPlaceholder')"
        class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
      />
    </section>

    <button
      class="w-full py-2 bg-green-600 hover:bg-green-500 text-white rounded-lg text-sm font-medium transition"
      @click="save"
    >
      {{ saved ? t('settings_saved') + ' ✓' : t('settings_save') }}
    </button>

    <!-- メンテナンス期間 -->
    <MaintenancePanel />

    <!-- ステータスページ -->
    <section class="space-y-2">
      <h3 class="text-sm font-medium text-gray-300">{{ t('settings_statusPageHeading') }}</h3>
      <p class="text-xs text-gray-500">{{ t('settings_statusPageDesc') }}</p>
      <button
        class="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm transition"
        @click="openStatusPage"
      >
        {{ t('settings_statusPageOpen') }}
      </button>
    </section>

    <!-- USPエクスポート -->
    <section class="space-y-2">
      <h3 class="text-sm font-medium text-gray-300">{{ t('settings_exportHeading') }}</h3>
      <p class="text-xs text-gray-500">{{ t('settings_exportDesc') }}</p>
      <div class="flex gap-2">
        <button
          class="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm transition"
          @click="exportForUsp"
        >
          {{ t('settings_export') }}
        </button>
        <button
          class="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm transition"
          @click="importFromFile"
        >
          {{ t('settings_import') }}
        </button>
      </div>
    </section>

    <!-- データ削除 -->
    <section class="space-y-2 border-t border-gray-800 pt-4">
      <h3 class="text-sm font-medium text-red-400">{{ t('settings_dataDeletionHeading') }}</h3>
      <p class="text-xs text-gray-500">{{ t('settings_dataDeletionDesc') }}</p>
      <button
        class="px-4 py-2 bg-red-900 hover:bg-red-800 text-red-200 rounded-lg text-sm transition"
        @click="clearAllData"
      >
        {{ t('settings_dataDeletionButton') }}
      </button>
    </section>
  </div>
</template>
