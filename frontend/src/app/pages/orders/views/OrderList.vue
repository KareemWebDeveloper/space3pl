<script setup lang="ts">
import { ArrowRight, Search, ShoppingBag } from '@lucide/vue'
import { computed, ref } from 'vue'
import DataState from '@/common/components/DataState.vue'
import PaginationControls from '@/common/components/PaginationControls.vue'
import StatusBadge from '@/common/components/StatusBadge.vue'
import { usePagedResource } from '@/services/usePagedResource'
import { getOrders } from '../orders.service'

const filter = ref('')
const { page, limit, result, names, loading, error, lookupWarning, load } = usePagedResource(getOrders, (orders) => [
  { path: 'customers', ids: orders.map((order) => order.customerId) },
  { path: 'warehouses', ids: orders.map((order) => order.primaryWarehouseId) },
])
const filtered = computed(() => {
  const term = filter.value.trim().toLowerCase()
  return (result.value?.data ?? []).filter((order) =>
    [order.id, order.status, order.customerId, order.primaryWarehouseId, names.value.customers?.get(order.customerId), names.value.warehouses?.get(order.primaryWarehouseId)]
      .some((value) => value?.toLowerCase().includes(term)),
  )
})
</script>

<template>
  <div class="page enter">
    <div class="page-heading"><div><p class="eyebrow"><span class="live-dot"></span> YOUR OPERATIONS</p><h1>Orders<span class="accent">.</span></h1><p class="muted">Every order, right where you need it.</p></div><span class="heading-chip"><ShoppingBag :size="16" /> ORDER MANAGEMENT</span></div>
    <section class="card data-card" aria-labelledby="orders-heading">
      <div class="card-heading"><div><p class="eyebrow">YOUR ORDER QUEUE</p><h2 id="orders-heading">All orders</h2><p class="muted small">Browse orders and investigate the details.</p></div><label class="search-field"><Search :size="17" aria-hidden="true" /><span class="sr-only">Filter orders on this page</span><input v-model="filter" placeholder="Filter this page..." /></label></div>
      <p class="filter-hint">Filtering applies to the current page only.</p>
      <p v-if="lookupWarning" class="inline-warning" role="status">{{ lookupWarning }}</p>
      <DataState :loading="loading" :error="error" :empty="filtered.length === 0" empty-message="No orders found on this page." @retry="load">
        <div class="table-scroll"><table><thead><tr><th>ORDER</th><th>CUSTOMER</th><th>WAREHOUSE</th><th>STATUS</th><th>PLACED</th><th><span class="sr-only">Details</span></th></tr></thead><tbody>
          <tr v-for="order in filtered" :key="order.id"><td><RouterLink class="table-link" :to="{ name: 'order-detail', params: { id: order.id } }">{{ order.id }}</RouterLink></td><td>{{ names.customers?.get(order.customerId) || order.customerId }}</td><td>{{ names.warehouses?.get(order.primaryWarehouseId) || order.primaryWarehouseId }}</td><td><StatusBadge :status="order.status" /></td><td>{{ new Date(order.placedAt).toLocaleDateString() }}</td><td><RouterLink class="icon-link" :to="{ name: 'order-detail', params: { id: order.id } }" :aria-label="`View ${order.id}`"><ArrowRight :size="17" /></RouterLink></td></tr>
        </tbody></table></div>
      </DataState>
      <PaginationControls v-if="result" :page="page" :limit="limit" :total="result.total" @change="page = $event" />
    </section>
  </div>
</template>
