<script setup lang="ts">
import { Search, Users } from '@lucide/vue'
import { computed, ref } from 'vue'
import DataState from '@/common/components/DataState.vue'
import PaginationControls from '@/common/components/PaginationControls.vue'
import { usePagedResource } from '@/services/usePagedResource'
import { getCustomers } from '../customers.service'

const filter = ref('')
const { page, limit, result, loading, error, load } = usePagedResource(getCustomers, () => [])
const filtered = computed(() => {
  const term = filter.value.trim().toLowerCase()
  return (result.value?.data ?? []).filter((customer) =>
    [customer.id, customer.name, customer.email].some((value) => value.toLowerCase().includes(term)),
  )
})
</script>

<template>
  <div class="page enter">
    <div class="page-heading"><div><p class="eyebrow"><span class="live-dot"></span> YOUR OPERATIONS</p><h1>Customers<span class="accent">.</span></h1><p class="muted">The people behind every order.</p></div><span class="heading-chip"><Users :size="16" /> CUSTOMER DIRECTORY</span></div>
    <section class="card data-card" aria-labelledby="customers-heading">
      <div class="card-heading"><div><p class="eyebrow">YOUR CUSTOMERS</p><h2 id="customers-heading">All customers</h2><p class="muted small">Browse customer records in your workspace.</p></div><label class="search-field"><Search :size="17" aria-hidden="true" /><span class="sr-only">Filter customers on this page</span><input v-model="filter" placeholder="Filter this page..." /></label></div>
      <p class="filter-hint">Filtering applies to the current page only.</p>
      <DataState :loading="loading" :error="error" :empty="filtered.length === 0" empty-message="No customers found on this page." @retry="load">
        <div class="table-scroll"><table><thead><tr><th>CUSTOMER</th><th>EMAIL</th><th>ID</th><th>CREATED</th></tr></thead><tbody>
          <tr v-for="customer in filtered" :key="customer.id"><td class="table-strong">{{ customer.name }}</td><td>{{ customer.email }}</td><td>{{ customer.id }}</td><td>{{ new Date(customer.createdAt).toLocaleDateString() }}</td></tr>
        </tbody></table></div>
      </DataState>
      <PaginationControls v-if="result" :page="page" :limit="limit" :total="result.total" @change="page = $event" />
    </section>
  </div>
</template>
