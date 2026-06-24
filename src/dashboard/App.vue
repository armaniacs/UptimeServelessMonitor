<script setup lang="ts">
import MonitorList from './components/MonitorList.vue'
</script>

<template>
  <div class="max-w-3xl mx-auto p-6">
    <header class="flex items-center justify-between mb-8">
      <h1 class="text-2xl font-bold text-white">Uptime Serverless Monitor</h1>
    </header>
    <MonitorList />
  </div>
</template>
