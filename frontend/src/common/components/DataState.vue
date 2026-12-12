<script setup lang="ts">
defineProps<{ loading?: boolean; error?: string; empty?: boolean; emptyMessage?: string }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <div v-if="loading" class="data-state" role="status"><span class="loading-orbit" aria-hidden="true"></span> Loading data...</div>
  <div v-else-if="error" class="data-state" role="alert">
    <p>{{ error }}</p>
    <button class="button button-quiet" @click="$emit('retry')">Try again</button>
  </div>
  <div v-else-if="empty" class="data-state">{{ emptyMessage || 'No records found.' }}</div>
  <slot v-else />
</template>
