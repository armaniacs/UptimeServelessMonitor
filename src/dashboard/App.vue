<script setup lang="ts">
import { ref } from 'vue'
import MonitorList from './components/MonitorList.vue'
import SettingsPanel from './components/SettingsPanel.vue'
import { t } from '@/shared/i18n'

const showSettings = ref(false)
</script>

<template>
  <div class="max-w-3xl mx-auto p-6">
    <header class="flex items-center justify-between mb-8">
      <h1 class="text-2xl font-bold text-white">Uptime Serverless Monitor</h1>
      <button
        class="text-sm text-gray-400 hover:text-white transition"
        @click="showSettings = !showSettings"
      >
        {{ showSettings ? t('app_back') : t('app_settings') }}
      </button>
    </header>

    <SettingsPanel v-if="showSettings" @close="showSettings = false" />
    <MonitorList v-else />
  </div>
</template>
