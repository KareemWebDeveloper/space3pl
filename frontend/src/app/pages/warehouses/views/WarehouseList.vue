<script setup lang="ts">
import { Search, Warehouse } from '@lucide/vue'
import { computed, ref } from 'vue'
import DataState from '@/common/components/DataState.vue'
import PaginationControls from '@/common/components/PaginationControls.vue'
import { usePagedResource } from '@/services/usePagedResource'
import { getWarehouses } from '../warehouses.service'

const filter = ref('')
const { page, limit, result, loading, error, load } = usePagedResource(getWarehouses, () => [])
const filtered = computed(() => {
  const term = filter.value.trim().toLowerCase()
  return (result.value?.data ?? []).filter((warehouse) =>
    [warehouse.id, warehouse.name, warehouse.location].some((value) => value.toLowerCase().includes(term)),
  )
})
</script>

<template>
  <div class="page enter">
    <div class="page-heading"><div><p class="eyebrow"><span class="live-dot"></span> YOUR OPERATIONS</p><h1>Warehouses<span class="accent">.</span></h1><p class="muted">A clear view of where your operations happen.</p></div><span class="heading-chip"><Warehouse :size="16" /> WAREHOUSE NETWORK</span></div>
    <section class="card data-card" aria-labelledby="warehouses-heading">
      <div class="card-heading"><div><p class="eyebrow">YOUR NETWORK</p><h2 id="warehouses-heading">All warehouses</h2><p class="muted small">Browse the locations in your workspace.</p></div><label class="search-field"><Search :size="17" aria-hidden="true" /><span class="sr-only">Filter warehouses on this page</span><input v-model="filter" placeholder="Filter this page..." /></label></div>
      <p class="filter-hint">Filtering applies to the current page only.</p>
      <DataState :loading="loading" :error="error" :empty="filtered.length === 0" empty-message="No warehouses found on this page." @retry="load">
        <div class="table-scroll"><table><thead><tr><th>WAREHOUSE</th><th>LOCATION</th><th>ID</th><th>CREATED</th></tr></thead><tbody>
          <tr v-for="warehouse in filtered" :key="warehouse.id"><td class="table-strong">{{ warehouse.name }}</td><td>{{ warehouse.location }}</td><td>{{ warehouse.id }}</td><td>{{ new Date(warehouse.createdAt).toLocaleDateString() }}</td></tr>
        </tbody></table></div>
      </DataState>
      <PaginationControls v-if="result" :page="page" :limit="limit" :total="result.total" @change="page = $event" />
    </section>
  </div>
</template>
