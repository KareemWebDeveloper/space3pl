<script setup lang="ts">
import { ArrowLeft, Boxes, MapPin, Sparkles, UserRound } from '@lucide/vue'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DataState from '@/common/components/DataState.vue'
import StatusBadge from '@/common/components/StatusBadge.vue'
import { errorMessage } from '@/services/api'
import WorkflowLaunchDialog from '@/app/pages/workflows/components/WorkflowLaunchDialog.vue'
import WorkflowRerunDialog from '@/app/pages/workflows/components/WorkflowRerunDialog.vue'
import { createWorkflow, getConsent, workflowError } from '@/app/pages/workflows/workflows.service'
import { getOrder } from '../orders.service'
import type { OrderDetail } from '../orders.types'

const route = useRoute()
const router = useRouter()
const order = ref<OrderDetail | null>(null)
const loading = ref(false)
const error = ref('')
const showConsent = ref(false)
const showRerun = ref(false)
const checking = ref(false)
const launchButton = ref<HTMLButtonElement | null>(null)
const creating = ref(false)
const createError = ref('')
const createUncertain = ref(false)
let controller: AbortController | undefined
let launchController: AbortController | undefined

const hasActiveWorkflow = computed(() => order.value?.workflows.some((workflow) =>
  ['PENDING', 'RUNNING', 'PAUSED', 'WAITING_FOR_APPROVAL', 'AWAITING_APPROVAL'].includes(workflow.status)) ?? false)

async function load() {
  controller?.abort()
  const request = new AbortController()
  controller = request
  loading.value = true
  error.value = ''
  order.value = null
  try {
    const data = await getOrder(String(route.params.id), request.signal)
    if (!request.signal.aborted) order.value = data
  } catch (caught) {
    if (!request.signal.aborted) error.value = errorMessage(caught)
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}

async function runWorkflow() {
  const request = launchController
  if (!order.value || !request || request.signal.aborted || creating.value || createUncertain.value) return
  creating.value = true
  createError.value = ''
  try {
    const workflow = await createWorkflow(order.value.id)
    if (!request.signal.aborted) await router.push({ name: 'workflow-detail', params: { id: workflow.id } })
  } catch (caught) {
    if (!request.signal.aborted) {
      createUncertain.value = true
      createError.value = `${workflowError(caught)} Check workflow history before retrying; the request may have started a workflow.`
    }
  } finally {
    if (!request.signal.aborted) creating.value = false
  }
}

async function checkConsent(request: AbortController) {
  checking.value = true
  try {
    const consent = await getConsent(request.signal)
    if (request.signal.aborted) return
    if (consent.active) await runWorkflow()
    else showConsent.value = true
  } catch (caught) {
    if (!request.signal.aborted) createError.value = workflowError(caught)
  } finally {
    if (!request.signal.aborted) checking.value = false
  }
}

async function requestWorkflow() {
  if (!order.value || checking.value || creating.value || createUncertain.value) return
  launchController?.abort()
  const request = new AbortController()
  launchController = request
  checking.value = true
  createError.value = ''
  try {
    const latest = await getOrder(order.value.id, request.signal)
    if (request.signal.aborted) return
    order.value = latest
    if (latest.workflows.length) showRerun.value = true
    else await checkConsent(request)
  } catch (caught) {
    if (!request.signal.aborted) createError.value = workflowError(caught)
  } finally {
    if (!request.signal.aborted) checking.value = false
  }
}

async function confirmRerun() {
  const request = launchController
  if (!showRerun.value || !request || request.signal.aborted) return
  showRerun.value = false
  checking.value = true
  await nextTick()
  if (!request.signal.aborted) await checkConsent(request)
}

async function closeDialog(kind: 'consent' | 'rerun') {
  if (kind === 'consent') showConsent.value = false
  else showRerun.value = false
  await nextTick()
  launchButton.value?.focus()
}

function price(cents: number, currency: string) {
  return `${currency} ${(cents / 100).toFixed(2)}`
}

function refreshOrder() {
  launchController?.abort()
  showConsent.value = false
  showRerun.value = false
  checking.value = false
  creating.value = false
  createError.value = ''
  createUncertain.value = false
  void load()
}

watch(() => route.params.id, () => {
  launchController?.abort()
  showConsent.value = false
  showRerun.value = false
  checking.value = false
  creating.value = false
  createError.value = ''
  createUncertain.value = false
  void load()
}, { immediate: true })
onUnmounted(() => {
  controller?.abort()
  launchController?.abort()
})
</script>

<template>
  <div class="page enter">
    <RouterLink class="back-link" to="/orders"><ArrowLeft :size="16" /> Back to orders</RouterLink>
    <DataState :loading="loading" :error="error" @retry="load">
      <template v-if="order">
        <div class="page-heading"><div><p class="eyebrow"><span class="live-dot"></span> ORDER DETAILS</p><div class="title-row"><h1>{{ order.id }}<span class="accent">.</span></h1><StatusBadge :status="order.status" /></div><p class="muted">Placed {{ new Date(order.placedAt).toLocaleString() }} · {{ order.destinationZone }}</p></div><div class="action-group"><button ref="launchButton" class="button button-primary" aria-haspopup="dialog" :aria-expanded="showConsent || showRerun" :disabled="checking || creating || createUncertain" @click="requestWorkflow"><Sparkles :size="16" /> {{ creating ? 'Starting…' : checking ? 'Checking…' : 'Run AI workflow' }}</button><span>Owner access required</span></div></div>
        <p v-if="createError && !showConsent" class="form-error workflow-launch-error" role="alert">{{ createError }} <button v-if="createUncertain" class="text-button" @click="refreshOrder">Refresh order</button></p>
        <WorkflowRerunDialog v-if="showRerun" :count="order.workflows.length" :has-active-workflow="hasActiveWorkflow" @close="closeDialog('rerun')" @confirm="confirmRerun" />
        <WorkflowLaunchDialog v-if="showConsent" :creating="creating" :create-error="createError" :create-uncertain="createUncertain" @close="closeDialog('consent')" @start="runWorkflow" @refresh="refreshOrder" />
        <div class="detail-grid">
          <div class="detail-main">
            <section class="card data-card"><div class="card-heading"><div><p class="eyebrow">FULFILLMENT DETAILS</p><h2>Order items</h2><p class="muted small">Availability at the primary warehouse.</p></div><span class="metric-icon blue"><Boxes :size="19" /></span></div>
              <div v-if="!order.items.length" class="data-state">This order has no items.</div>
              <div v-else class="table-scroll"><table><thead><tr><th>PRODUCT</th><th>QTY</th><th>UNIT PRICE</th><th>ON HAND</th><th>RESERVED</th><th>AVAILABLE</th></tr></thead><tbody>
                <tr v-for="item in order.items" :key="item.id"><td><strong>{{ item.product.name }}</strong><div class="muted small">{{ item.product.sku }}</div></td><td>{{ item.quantity }}</td><td>{{ price(item.unitPriceCents, order.currency) }}</td><td>{{ item.inventory?.quantityOnHand ?? '—' }}</td><td>{{ item.inventory?.reservedQuantity ?? '—' }}</td><td><span v-if="item.inventory" class="status-badge" :class="item.inventory.availableQuantity >= item.quantity ? 'status-fulfilled' : 'status-cancelled'">{{ item.inventory.availableQuantity }}</span><span v-else class="muted">Unknown</span></td></tr>
              </tbody></table></div>
              <p class="table-footnote">Unknown means no inventory record exists for this warehouse and product.</p>
            </section>
            <section class="card data-card"><div class="card-heading"><div><p class="eyebrow">INTELLIGENCE</p><h2>Workflow history</h2><p class="muted small">Investigations associated with this order.</p></div><Sparkles :size="20" class="accent" /></div>
              <div v-if="!order.workflows.length" class="data-state">No workflows for this order yet.</div>
              <ul v-else class="workflow-list"><li v-for="workflow in order.workflows" :key="workflow.id"><div><RouterLink class="table-link" :to="{ name: 'workflow-detail', params: { id: workflow.id } }">{{ workflow.name }}</RouterLink><p class="muted small">{{ workflow.currentStep || workflow.type }} · {{ new Date(workflow.createdAt).toLocaleString() }}</p></div><StatusBadge :status="workflow.status" /></li></ul>
            </section>
          </div>
          <aside class="card detail-aside"><p class="eyebrow">ORDER CONTEXT</p><h2>The essentials</h2><div class="detail-meta"><span class="meta-icon"><UserRound :size="17" /></span><div><span>Customer</span><strong>{{ order.customer.name }}</strong><small>{{ order.customer.id }}</small></div></div><div class="detail-meta"><span class="meta-icon"><MapPin :size="17" /></span><div><span>Primary warehouse</span><strong>{{ order.primaryWarehouse.name }}</strong><small>{{ order.primaryWarehouse.id }}</small></div></div><div class="detail-meta"><span class="meta-icon"><Boxes :size="17" /></span><div><span>Promised delivery</span><strong>{{ new Date(order.promisedDeliveryAt).toLocaleString() }}</strong></div></div></aside>
        </div>
      </template>
    </DataState>
  </div>
</template>
