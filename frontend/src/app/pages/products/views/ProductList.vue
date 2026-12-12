<script setup lang="ts">
import { Package, Search } from '@lucide/vue'
import { computed, ref } from 'vue'
import DataState from '@/common/components/DataState.vue'
import PaginationControls from '@/common/components/PaginationControls.vue'
import { usePagedResource } from '@/services/usePagedResource'
import { getProducts } from '../products.service'

const filter = ref('')
const { page, limit, result, loading, error, load } = usePagedResource(getProducts, () => [])
const filtered = computed(() => {
  const term = filter.value.trim().toLowerCase()
  return (result.value?.data ?? []).filter((product) =>
    [product.id, product.name, product.sku].some((value) => value.toLowerCase().includes(term)),
  )
})
</script>

<template>
  <div class="page enter">
    <div class="page-heading"><div><p class="eyebrow"><span class="live-dot"></span> YOUR OPERATIONS</p><h1>Products<span class="accent">.</span></h1><p class="muted">Your catalog, all in one place.</p></div><span class="heading-chip"><Package :size="16" /> PRODUCT CATALOG</span></div>
    <section class="card data-card" aria-labelledby="products-heading">
      <div class="card-heading"><div><p class="eyebrow">YOUR CATALOG</p><h2 id="products-heading">All products</h2><p class="muted small">Browse products and their identifiers.</p></div><label class="search-field"><Search :size="17" aria-hidden="true" /><span class="sr-only">Filter products on this page</span><input v-model="filter" placeholder="Filter this page..." /></label></div>
      <p class="filter-hint">Filtering applies to the current page only.</p>
      <DataState :loading="loading" :error="error" :empty="filtered.length === 0" empty-message="No products found on this page." @retry="load">
        <div class="table-scroll"><table><thead><tr><th>PRODUCT</th><th>SKU</th><th>ID</th><th>CREATED</th></tr></thead><tbody>
          <tr v-for="product in filtered" :key="product.id"><td class="table-strong">{{ product.name }}</td><td>{{ product.sku }}</td><td>{{ product.id }}</td><td>{{ new Date(product.createdAt).toLocaleDateString() }}</td></tr>
        </tbody></table></div>
      </DataState>
      <PaginationControls v-if="result" :page="page" :limit="limit" :total="result.total" @change="page = $event" />
    </section>
  </div>
</template>
