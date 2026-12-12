<script setup lang="ts">
defineProps<{ page: number; limit: number; total: number }>()
defineEmits<{ change: [page: number] }>()
</script>

<template>
  <div class="pagination">
    <span>Page {{ page }} · {{ total }} total records</span>
    <div class="pagination-actions">
      <button class="button button-quiet" :disabled="page <= 1" @click="$emit('change', page - 1)">Previous</button>
      <button class="button button-quiet" :disabled="page * limit >= total" @click="$emit('change', page + 1)">Next</button>
    </div>
  </div>
</template>
