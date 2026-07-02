<script setup lang="ts">
import { ref, onMounted } from 'vue'
import type { AppSettings, UshConfig } from '@/shared/types'
import { DEFAULT_SETTINGS } from '@/shared/types'
import { buildExportJson } from '@/shared/export'
import { parseImportJson } from '@/shared/import'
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
      alert(`インポートエラー: ${(e as Error).message}`)
      return
    }
    await db.monitorsImport(parsed.monitors)
    if (parsed.ush && confirm('USH設定も上書きしますか？')) {
      const current = await new Promise<AppSettings>(r => chrome.storage.local.get('settings', d => r({ ...DEFAULT_SETTINGS, ...(d['settings'] ?? {}) })))
      chrome.storage.local.set({ settings: { ...current, ush: parsed.ush } })
    }
    chrome.runtime.sendMessage({ type: 'run-now' }).catch(() => {})
    alert(`${parsed.monitors.length} 件のモニターをインポートしました`)
  }
  input.click()
}

function openStatusPage() {
  const url = chrome.runtime.getURL('src/status/index.html')
  window.open(url, '_blank')
}

async function clearAllData() {
  if (!confirm('全データを削除しますか？この操作は元に戻せません。')) return
  await db.dbPurge()
  chrome.storage.local.clear()
  emit('close')
}
</script>

<template>
  <div class="bg-gray-900 rounded-xl p-6 space-y-6">
    <div class="flex items-center justify-between">
      <h2 class="text-lg font-semibold text-white">設定</h2>
      <button class="text-gray-400 hover:text-white transition" @click="emit('close')">✕</button>
    </div>

    <!-- DoH設定 -->
    <section class="space-y-3">
      <h3 class="text-sm font-medium text-gray-300">DNS over HTTPS</h3>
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
        <span class="text-sm text-gray-400">DoH を有効にする</span>
      </div>
      <input
        v-if="settings.doh_enabled"
        id="settings-doh-provider"
        v-model="settings.doh_provider"
        aria-label="DoH プロバイダー"
        placeholder="https://cloudflare-dns.com/dns-query"
        class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
      />
    </section>

    <!-- 通知設定 -->
    <section class="space-y-3">
      <h3 class="text-sm font-medium text-gray-300">通知設定</h3>
      <div class="flex gap-2 items-center">
        <label for="settings-realert-interval" class="text-sm text-gray-400 w-32 shrink-0">DOWN再通知間隔</label>
        <select
          id="settings-realert-interval"
          v-model.number="settings.notify_re_alert_minutes"
          class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none"
        >
          <option :value="0">毎回通知</option>
          <option :value="10">10分ごと</option>
          <option :value="30">30分ごと</option>
          <option :value="60">1時間ごと</option>
          <option :value="360">6時間ごと</option>
        </select>
      </div>
      <label class="flex items-center gap-2 text-sm text-gray-400 cursor-pointer">
        <input v-model="settings.notify_on_recovery" type="checkbox" class="accent-green-500" />
        回復時に通知する
      </label>
    </section>

    <!-- グラフ設定 -->
    <section class="space-y-3">
      <h3 class="text-sm font-medium text-gray-300">グラフ設定</h3>
      <div class="flex gap-2 items-center">
        <label for="settings-chart-line-width" class="text-sm text-gray-400 w-32 shrink-0">グラフ線太さ</label>
        <select
          id="settings-chart-line-width"
          v-model.number="settings.chart_line_width"
          class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none"
        >
          <option :value="1">細い（1px）</option>
          <option :value="3">標準（3px）</option>
          <option :value="5">太い（5px）</option>
        </select>
      </div>
    </section>

    <!-- データ保持ポリシー -->
    <section class="space-y-3">
      <h3 class="text-sm font-medium text-gray-300">データ保持ポリシー</h3>
      <div class="space-y-2">
        <label class="flex items-start gap-3 text-sm text-gray-400 cursor-pointer">
          <input type="radio" value="extended" v-model="settings.retention_mode" class="mt-0.5 accent-green-500" />
          <span>
            <span class="text-white font-medium">拡張（15ヶ月）</span>
            <span class="text-gray-500 ml-1">推奨</span>
            <br />
            <span class="text-xs">直近7日は生データ、7〜90日は1時間集約、90日〜15ヶ月は1日集約、15ヶ月超は1週間集約</span>
          </span>
        </label>
        <label class="flex items-start gap-3 text-sm text-gray-400 cursor-pointer">
          <input type="radio" value="compact" v-model="settings.retention_mode" class="mt-0.5 accent-green-500" />
          <span>
            <span class="text-white font-medium">コンパクト（90日削除）</span>
            <br />
            <span class="text-xs">直近7日は生データ、7〜90日は1時間集約、90日超は削除</span>
          </span>
        </label>
      </div>
    </section>

    <!-- USH連携 -->
    <section class="space-y-3">
      <h3 class="text-sm font-medium text-gray-300">USH 連携（オプション）</h3>
      <input
        id="settings-ush-endpoint"
        v-model="ushEndpoint"
        aria-label="USH エンドポイント"
        placeholder="https://your.ush.example.com"
        class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
      />
      <input
        id="settings-ush-api-key"
        v-model="ushApiKey"
        type="password"
        aria-label="USH API キー"
        placeholder="API Key"
        class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
      />
    </section>

    <button
      class="w-full py-2 bg-green-600 hover:bg-green-500 text-white rounded-lg text-sm font-medium transition"
      @click="save"
    >
      {{ saved ? '保存しました ✓' : '設定を保存' }}
    </button>

    <!-- メンテナンス期間 -->
    <MaintenancePanel />

    <!-- ステータスページ -->
    <section class="space-y-2">
      <h3 class="text-sm font-medium text-gray-300">ステータスページ</h3>
      <p class="text-xs text-gray-500">現在の稼働状況を閲覧専用のページで確認・共有できます。</p>
      <button
        class="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm transition"
        @click="openStatusPage"
      >
        ステータスページを開く
      </button>
    </section>

    <!-- USPエクスポート -->
    <section class="space-y-2">
      <h3 class="text-sm font-medium text-gray-300">USP 用設定エクスポート</h3>
      <p class="text-xs text-gray-500">監視設定をJSONファイルとしてエクスポートし、USPに引き渡せます。</p>
      <div class="flex gap-2">
        <button
          class="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm transition"
          @click="exportForUsp"
        >
          エクスポート
        </button>
        <button
          class="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm transition"
          @click="importFromFile"
        >
          インポート
        </button>
      </div>
    </section>

    <!-- データ削除 -->
    <section class="space-y-2 border-t border-gray-800 pt-4">
      <h3 class="text-sm font-medium text-red-400">データ削除</h3>
      <p class="text-xs text-gray-500">全ての監視設定と計測データをローカルから削除します。</p>
      <button
        class="px-4 py-2 bg-red-900 hover:bg-red-800 text-red-200 rounded-lg text-sm transition"
        @click="clearAllData"
      >
        全データを削除
      </button>
    </section>
  </div>
</template>
