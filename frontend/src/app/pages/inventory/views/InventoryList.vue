<script setup lang="ts">
import { Boxes, Search } from '@lucide/vue'
import { computed, ref } from 'vue'
import DataState from '@/common/components/DataState.vue'
import PaginationControls from '@/common/components/PaginationControls.vue'
import { usePagedResource } from '@/services/usePagedResource'
import { getInventory } from '../inventory.service'

const filter = ref('')
const { page, limit, result, names, loading, error, lookupWarning, load } = usePagedResource(getInventory, (inventory) => [
  { path: 'products', ids: inventory.map((item) => item.productId) },
  { path: 'warehouses', ids: inventory.map((item) => item.warehouseId) },
])
const filtered = computed(() => {
  const term = filter.value.trim().toLowerCase()
  return (result.value?.data ?? []).filter((item) =>
    [item.productId, item.warehouseId, names.value.products?.get(item.productId), names.value.warehouses?.get(item.warehouseId)]
      .some((value) => value?.toLowerCase().includes(term)),
  )
})
</script>

<template>
  <div class="page enter">
    <div class="page-heading"><div><p class="eyebrow"><span class="live-dot"></span> YOUR OPERATIONS</p><h1>Inventory<span class="accent">.</span></h1><p class="muted">Know what's available, wherever it lives.</p></div><span class="heading-chip"><Boxes :size="16" /> STOCK VISIBILITY</span></div>
    <section class="card data-card" aria-labelledby="inventory-heading">
      <div class="card-heading"><div><p class="eyebrow">STOCK AT A GLANCE</p><h2 id="inventory-heading">Warehouse inventory</h2><p class="muted small">Stock and reservations across your warehouses.</p></div><label class="search-field"><Search :size="17" aria-hidden="true" /><span class="sr-only">Filter inventory on this page</span><input v-model="filter" placeholder="Filter this page..." /></label></div>
      <p class="filter-hint">Filtering applies to the current page only.</p>
      <p v-if="lookupWarning" class="inline-warning" role="status">{{ lookupWarning }}</p>
      <DataState :loading="loading" :error="error" :empty="filtered.length === 0" empty-message="No inventory found on this page." @retry="load">
        <div class="table-scroll"><table><thead><tr><th>PRODUCT</th><th>WAREHOUSE</th><th>ON HAND</th><th>RESERVED</th><th>AVAILABLE</th><th>STOCK</th></tr></thead><tbody>
          <tr v-for="item in filtered" :key="item.id"><td class="table-strong">{{ names.products?.get(item.productId) || item.productId }}</td><td>{{ names.warehouses?.get(item.warehouseId) || item.warehouseId }}</td><td>{{ item.quantityOnHand }}</td><td>{{ item.reservedQuantity }}</td><td class="table-strong">{{ item.availableQuantity }}</td><td><span class="status-badge" :class="item.availableQuantity > 0 ? 'status-fulfilled' : 'status-cancelled'">{{ item.availableQuantity > 0 ? 'Available' : 'Unavailable' }}</span></td></tr>
        </tbody></table></div>
      </DataState>
      <PaginationControls v-if="result" :page="page" :limit="limit" :total="result.total" @change="page = $event" />
    </section>
  </div>
</template>
