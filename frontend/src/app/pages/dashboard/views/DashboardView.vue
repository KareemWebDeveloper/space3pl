<script setup lang="ts">
import { Activity, AlertTriangle, ArrowRight, Boxes, CalendarClock, ChevronDown, CircleDashed, ClipboardCheck, PackageCheck, RefreshCw, Sparkles, Warehouse } from '@lucide/vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import DataState from '@/common/components/DataState.vue'
import StatusBadge from '@/common/components/StatusBadge.vue'
import { errorMessage } from '@/services/api'
import { getOrder } from '@/app/pages/orders/orders.service'
import { useAuthStore } from '@/app/pages/auth/auth.store'
import WorkflowLaunchDialog from '@/app/pages/workflows/components/WorkflowLaunchDialog.vue'
import WorkflowRerunDialog from '@/app/pages/workflows/components/WorkflowRerunDialog.vue'
import ProposalSummary from '@/app/pages/workflows/components/ProposalSummary.vue'
import { createWorkflow, getConsent, workflowError } from '@/app/pages/workflows/workflows.service'
import { batchResults, batchRunning, startBatch, syncBatchSession } from '@/app/pages/workflows/workflow-batch'
import type { WorkflowDetail } from '@/app/pages/workflows/workflows.types'
import { decideApproval, getApproval, getApprovals, getDashboard } from '../dashboard.service'
import type { Approval, DashboardData } from '../dashboard.types'

const router = useRouter()
const auth = useAuthStore()
syncBatchSession(auth.token)
const dashboard = ref<DashboardData | null>(null)
const approvedProposals = ref<Approval[]>([])
const loading = ref(false)
const error = ref('')
const approvalsError = ref('')
const selectedApprovalId = ref('')
const approval = ref<Approval | null>(null)
const approvalLoading = ref(false)
const approvalError = ref('')
const decisionError = ref('')
const decisionUncertain = ref(false)
const decisionMessage = ref('')
const decisionNote = ref('')
const deciding = ref(false)
const showConsent = ref(false)
const showRerun = ref(false)
const checkingConsent = ref(false)
const creatingWorkflow = ref(false)
const createError = ref('')
const createUncertain = ref(false)
const selectedOrderId = ref('')
const rerunCount = ref(0)
const selectedOrderIds = ref<string[]>([])
const batchOrderIds = ref<string[]>([])
const isBatch = ref(false)
let controller: AbortController | undefined
let launchController: AbortController | undefined
let approvalController: AbortController | undefined

const activeOrderWorkflows = computed(() => new Map(
  (dashboard.value?.activeWorkflows ?? []).map((workflow) => [workflow.orderId, workflow]),
))
const eligibleOrderIds = computed(() => (dashboard.value?.atRiskOrders ?? [])
  .filter((order) => !activeOrderWorkflows.value.has(order.id)).map((order) => order.id))
const allOrdersSelected = computed(() => eligibleOrderIds.value.length > 0 &&
  eligibleOrderIds.value.every((id) => selectedOrderIds.value.includes(id)))
const launching = computed(() => creatingWorkflow.value || batchRunning.value)
watch(batchRunning, (running, wasRunning) => {
  if (!running && wasRunning) void load()
})

async function load() {
  controller?.abort()
  const request = new AbortController()
  controller = request
  loading.value = true
  error.value = ''
  approvalsError.value = ''
  const [dashboardResult, approvalsResult] = await Promise.allSettled([
    getDashboard(request.signal),
    getApprovals(1, 100, request.signal),
  ])
  if (request.signal.aborted) return
  if (dashboardResult.status === 'fulfilled') {
    dashboard.value = dashboardResult.value
    const active = new Set(dashboardResult.value.activeWorkflows.map((workflow) => workflow.orderId))
    const eligible = new Set(dashboardResult.value.atRiskOrders.filter((order) => !active.has(order.id)).map((order) => order.id))
    selectedOrderIds.value = selectedOrderIds.value.filter((id) => eligible.has(id))
  }
  else error.value = errorMessage(dashboardResult.reason)
  if (approvalsResult.status === 'fulfilled' && dashboardResult.status === 'fulfilled') {
    const pausedWorkflowIds = new Set(
      dashboardResult.value.activeWorkflows
        .filter((workflow) => workflow.status === 'PAUSED')
        .map((workflow) => workflow.id),
    )
    approvedProposals.value = approvalsResult.value.data.filter((item) =>
      item.status === 'APPROVED' && pausedWorkflowIds.has(item.workflowId))
  } else if (approvalsResult.status === 'rejected') {
    approvalsError.value = errorMessage(approvalsResult.reason)
  } else {
    approvalsError.value = 'Workflow statuses could not be loaded.'
  }
  loading.value = false
}

async function fetchApproval(id: string) {
  approvalController?.abort()
  const request = new AbortController()
  approvalController = request
  approvalError.value = ''
  decisionError.value = ''
  approvalLoading.value = true
  try {
    const result = await getApproval(id, request.signal)
    if (!request.signal.aborted && selectedApprovalId.value === id) {
      approval.value = result
      decisionUncertain.value = false
    }
  } catch (caught) {
    if (!request.signal.aborted && selectedApprovalId.value === id) approvalError.value = workflowError(caught)
  } finally {
    if (!request.signal.aborted) approvalLoading.value = false
  }
}

async function openApproval(id: string) {
  if (deciding.value) return
  if (selectedApprovalId.value === id) {
    approvalController?.abort()
    selectedApprovalId.value = ''
    return
  }
  selectedApprovalId.value = id
  approval.value = null
  decisionNote.value = ''
  await fetchApproval(id)
}

async function submitDecision(decision: 'APPROVED' | 'REJECTED', executeNow = false) {
  if (!approval.value || approval.value.status !== 'PENDING' || deciding.value || decisionUncertain.value) return
  deciding.value = true
  decisionError.value = ''
  decisionMessage.value = ''
  try {
    await decideApproval(approval.value.id, decision, approval.value.proposalHash, decisionNote.value.trim() || undefined,
      decision === 'APPROVED' ? executeNow : undefined)
    decisionMessage.value = decision === 'REJECTED' ? 'Proposal rejected.' :
      executeNow ? 'Approval recorded and simulated actions completed.' : 'Approval recorded. Simulated actions have not been executed.'
    selectedApprovalId.value = ''
    approval.value = null
    await load()
  } catch (caught) {
    decisionUncertain.value = true
    decisionError.value = `${workflowError(caught)} Refresh before retrying; the decision${executeNow ? ' or execution' : ''} may have been recorded.`
  } finally {
    deciding.value = false
  }
}

async function refreshDecision(id: string) {
  await Promise.all([fetchApproval(id), load()])
}

async function beginWorkflow(orderId: string) {
  if (launching.value) return
  isBatch.value = false
  batchOrderIds.value = []
  launchController?.abort()
  const request = new AbortController()
  launchController = request
  selectedOrderId.value = orderId
  createError.value = ''
  createUncertain.value = false
  checkingConsent.value = true
  try {
    const order = await getOrder(orderId, request.signal)
    if (request.signal.aborted) return
    const active = order.workflows.find((workflow) =>
      ['PENDING', 'RUNNING', 'PAUSED', 'WAITING_FOR_APPROVAL', 'AWAITING_APPROVAL'].includes(workflow.status))
    if (active) {
      await router.push({ name: 'workflow-detail', params: { id: active.id } })
      return
    }
    if (order.workflows.length) {
      rerunCount.value = order.workflows.length
      showRerun.value = true
      return
    }
    await checkConsent(request)
  } catch (caught) {
    if (!request.signal.aborted) createError.value = workflowError(caught)
  } finally {
    if (!request.signal.aborted) checkingConsent.value = false
  }
}

async function beginBatch() {
  if (!selectedOrderIds.value.length || checkingConsent.value || launching.value) return
  launchController?.abort()
  const request = new AbortController()
  launchController = request
  isBatch.value = true
  batchOrderIds.value = []
  batchResults.value = []
  createError.value = ''
  createUncertain.value = false
  checkingConsent.value = true
  const ids = [...selectedOrderIds.value]
  const results = await Promise.allSettled(ids.map((id) => getOrder(id, request.signal)))
  if (request.signal.aborted) return
  let historyCount = 0
  results.forEach((result, index) => {
    const orderId = ids[index]!
    if (result.status === 'rejected') {
      batchResults.value.push({ orderId, message: `Could not check workflow history: ${workflowError(result.reason)}` })
      return
    }
    if (result.value.workflows.some((workflow) =>
      ['PENDING', 'RUNNING', 'PAUSED', 'WAITING_FOR_APPROVAL', 'AWAITING_APPROVAL'].includes(workflow.status))) {
      batchResults.value.push({ orderId, message: 'Skipped: an active workflow already exists.' })
      return
    }
    if (result.value.workflows.length) historyCount++
    batchOrderIds.value.push(orderId)
  })
  checkingConsent.value = false
  if (!batchOrderIds.value.length) return
  if (historyCount) {
    rerunCount.value = historyCount
    showRerun.value = true
  } else {
    await checkConsent(request)
  }
}

async function checkConsent(request: AbortController) {
  checkingConsent.value = true
  try {
    const consent = await getConsent(request.signal)
    if (request.signal.aborted) return
    if (consent.active) await startWorkflow(request)
    else showConsent.value = true
  } catch (caught) {
    if (!request.signal.aborted) createError.value = workflowError(caught)
  } finally {
    if (!request.signal.aborted) checkingConsent.value = false
  }
}

async function confirmRerun() {
  showRerun.value = false
  const request = launchController
  if (request && !request.signal.aborted) await checkConsent(request)
}

async function startWorkflow(request = launchController) {
  if (isBatch.value) {
    if (!request || request.signal.aborted || !batchOrderIds.value.length || launching.value || createUncertain.value) return
    createError.value = ''
    const ids = [...batchOrderIds.value]
    selectedOrderIds.value = []
    batchOrderIds.value = []
    showConsent.value = false
    await startBatch(ids, () => auth.token)
    return
  }
  if (!request || request.signal.aborted || !selectedOrderId.value || launching.value || createUncertain.value) return
  creatingWorkflow.value = true
  createError.value = ''
  try {
    const workflow: WorkflowDetail = await createWorkflow(selectedOrderId.value, true)
    if (!request.signal.aborted) await router.push({ name: 'workflow-detail', params: { id: workflow.id } })
  } catch (caught) {
    if (!request.signal.aborted) {
      createUncertain.value = true
      createError.value = `${workflowError(caught)} Check workflow history before retrying; the request may have started a workflow.`
    }
  } finally {
    if (!request.signal.aborted) creatingWorkflow.value = false
  }
}

function closeConsent() {
  showConsent.value = false
  createError.value = ''
}

function refreshAfterWorkflowError() {
  showConsent.value = false
  launchController?.abort()
  createError.value = ''
  createUncertain.value = false
  void load()
}

onMounted(load)
onUnmounted(() => {
  controller?.abort()
  launchController?.abort()
  approvalController?.abort()
})
</script>

<template>
  <div class="page enter">
    <div class="page-heading">
      <div>
        <p class="eyebrow"><span class="live-dot"></span> OPERATIONS OVERVIEW</p>
        <h1>Your command center<span class="accent">.</span></h1>
        <p class="muted">Review orders at risk, active analysis, and decisions waiting for you.</p>
      </div>
      <div class="heading-chip"><Sparkles :size="16" /> SPACE3PL WORKSPACE</div>
    </div>

    <DataState :loading="loading && !dashboard" :error="!dashboard ? error : ''" @retry="load">
      <template v-if="dashboard">
        <p v-if="error" class="form-error" role="alert">Dashboard refresh failed: {{ error }} <button class="text-button" @click="load">Retry</button></p>
        <p v-if="createError && !showConsent" class="form-error workflow-launch-error" role="alert">
          {{ createError }} <button v-if="createUncertain" class="text-button" @click="refreshAfterWorkflowError">Refresh dashboard</button>
        </p>

        <section class="metric-grid" aria-label="Dashboard summary">
          <article class="card metric">
            <div class="metric-top"><span class="metric-icon violet"><CircleDashed :size="19" /></span><span class="metric-tag">NEEDS REVIEW</span></div>
            <p class="metric-label">Pending approvals</p><strong class="metric-value">{{ dashboard.pendingApprovals.length }}</strong>
            <p class="metric-caption">Proposals waiting for an owner decision · up to 10 shown</p>
          </article>
          <article class="card metric">
            <div class="metric-top"><span class="metric-icon cyan"><Activity :size="19" /></span><span class="metric-tag">IN PROGRESS</span></div>
            <p class="metric-label">Active workflows</p><strong class="metric-value">{{ dashboard.activeWorkflows.length }}</strong>
            <p class="metric-caption">Current fulfillment investigations · up to 10 shown</p>
          </article>
          <article class="card metric">
            <div class="metric-top"><span class="metric-icon blue"><PackageCheck :size="19" /></span><span class="metric-tag">ORDER WATCH</span></div>
            <p class="metric-label">Orders at risk</p><strong class="metric-value">{{ dashboard.atRiskOrders.length }}</strong>
            <p class="metric-caption">Stock or delivery concerns · up to 10 shown</p>
          </article>
        </section>

        <section class="dashboard-section">
          <div class="section-heading"><div><p class="eyebrow">OWNER REVIEW</p><h2>Pending approvals</h2><p class="muted small">Review proposed actions before making a decision.</p></div><span class="section-count">{{ dashboard.pendingApprovals.length }} awaiting review</span></div>
          <p v-if="decisionMessage" class="notice" role="status">{{ decisionMessage }}</p>
          <div v-if="!dashboard.pendingApprovals.length" class="card data-state">No approvals are waiting for review.</div>
          <div v-else class="dashboard-list">
            <article v-for="item in dashboard.pendingApprovals" :key="item.id" class="card approval-card" :class="{ 'approval-card-open': selectedApprovalId === item.id }">
              <div class="approval-card-header">
                <span class="approval-card-icon"><ClipboardCheck :size="20" aria-hidden="true" /></span>
                <div class="approval-card-copy">
                  <div class="approval-card-meta"><span>ORDER {{ item.orderId }}</span><span>Requested {{ new Date(item.createdAt).toLocaleDateString() }}</span></div>
                  <h3>{{ item.title }}</h3><p>{{ item.description }}</p>
                </div>
                <div class="approval-card-controls">
                  <StatusBadge :status="item.status" />
                  <button class="button button-quiet approval-toggle" :disabled="deciding" :aria-expanded="selectedApprovalId === item.id" :aria-controls="`approval-review-${item.id}`" @click="openApproval(item.id)">
                    {{ selectedApprovalId === item.id ? 'Close proposal' : 'Review proposal' }} <ChevronDown :size="16" :class="{ 'chevron-open': selectedApprovalId === item.id }" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <Transition name="approval-expand">
                <div v-show="selectedApprovalId === item.id" :id="`approval-review-${item.id}`" class="approval-expand" :inert="selectedApprovalId !== item.id">
                  <div class="approval-expand-inner">
                    <div class="approval-review">
                      <DataState :loading="approvalLoading" :error="approvalError" @retry="fetchApproval(item.id)">
                        <template v-if="approval && approval.id === item.id">
                          <ProposalSummary :proposal="approval.proposedActions" />
                          <div class="approval-decision">
                            <div><h4>Make a decision</h4><p class="muted small">Your decision is recorded in the audit history.</p></div>
                            <label class="approval-note-label" :for="`approval-note-${item.id}`">Decision note <span class="muted">(optional)</span></label>
                            <textarea :id="`approval-note-${item.id}`" v-model="decisionNote" maxlength="1000" rows="2" placeholder="Add context for the audit history"></textarea>
                            <p v-if="decisionError" class="form-error" role="alert">{{ decisionError }}</p>
                            <button v-if="decisionUncertain" class="button button-quiet" :disabled="deciding" @click="refreshDecision(item.id)">Refresh approval status</button>
                            <div v-if="approval.status === 'PENDING'" class="approval-actions">
                              <button class="button button-quiet" :disabled="deciding || decisionUncertain" @click="submitDecision('REJECTED')">Reject proposal</button>
                              <button class="button button-quiet" :disabled="deciding || decisionUncertain" @click="submitDecision('APPROVED')">Approve proposal</button>
                              <button class="button button-primary" :disabled="deciding || decisionUncertain" @click="submitDecision('APPROVED', true)">{{ deciding ? 'Saving…' : 'Approve and execute simulated actions' }}</button>
                            </div>
                            <p v-else class="muted small">This approval is now {{ approval.status.toLowerCase() }}. Open the workflow to review its current status.</p>
                            <p class="muted small">Approve alone leaves the workflow paused; approve and execute immediately applies the simulated actions after server revalidation. Neither creates a shipment.</p>
                          </div>
                        </template>
                      </DataState>
                    </div>
                  </div>
                </div>
              </Transition>
            </article>
          </div>
        </section>

        <section class="dashboard-section">
          <div class="section-heading"><div><p class="eyebrow">LIVE EXECUTION</p><h2>Active workflows</h2></div></div>
          <div v-if="!dashboard.activeWorkflows.length" class="card data-state">No fulfillment workflows are active.</div>
          <div v-else class="dashboard-list">
            <article v-for="workflow in dashboard.activeWorkflows" :key="workflow.id" class="card dashboard-row">
              <div><RouterLink class="table-link" :to="{ name: 'workflow-detail', params: { id: workflow.id } }">{{ workflow.name }}</RouterLink><p class="muted small">Order {{ workflow.orderId }} · {{ workflow.customerName }} · {{ workflow.currentStep || workflow.executionMode }}</p></div>
              <StatusBadge :status="workflow.status" />
              <RouterLink class="text-button" :to="{ name: 'workflow-detail', params: { id: workflow.id } }">Open <ArrowRight :size="14" /></RouterLink>
            </article>
          </div>
        </section>

        <section class="dashboard-section">
          <div class="section-heading"><div><p class="eyebrow">OWNER ACTION</p><h2>Pending execution</h2><p class="muted small">Approved proposals awaiting simulated execution. Open a workflow to review and execute.</p></div></div>
          <p v-if="approvalsError" class="form-error" role="alert">Approved proposals unavailable: {{ approvalsError }} <button class="text-button" @click="load">Retry</button></p>
          <div v-if="!approvalsError && !approvedProposals.length" class="card data-state">No approved proposals are waiting for execution.</div>
          <ul v-else-if="!approvalsError" class="card execution-notices">
            <li v-for="item in approvedProposals" :key="item.id" class="execution-notice">
              <span class="execution-notice-icon"><ClipboardCheck :size="18" aria-hidden="true" /></span>
              <div class="execution-notice-copy"><strong>Order {{ item.proposedActions.orderId }}</strong><p>Proposal approved · awaiting execution</p></div>
              <RouterLink class="text-button" :to="{ name: 'workflow-detail', params: { id: item.workflowId } }">Open workflow <ArrowRight :size="14" aria-hidden="true" /></RouterLink>
            </li>
          </ul>
        </section>

        <section class="dashboard-section">
          <div class="section-heading"><div><p class="eyebrow">INVESTIGATE</p><h2>Orders at risk</h2><p class="muted small">Investigate individually or select multiple orders for background analysis.</p></div><RouterLink class="text-button" to="/orders">All orders <ArrowRight :size="14" /></RouterLink></div>
          <div v-if="dashboard.atRiskOrders.length" class="batch-toolbar">
            <div class="batch-selection">
              <label class="batch-select-all"><input type="checkbox" :checked="allOrdersSelected" :indeterminate.prop="selectedOrderIds.length > 0 && !allOrdersSelected" :disabled="!eligibleOrderIds.length || checkingConsent || launching" @change="selectedOrderIds = ($event.target as HTMLInputElement).checked ? [...eligibleOrderIds] : []" /><span>Select eligible orders</span></label>
              <span class="batch-count" aria-live="polite">{{ selectedOrderIds.length }} of {{ eligibleOrderIds.length }} selected</span>
            </div>
            <div class="batch-actions">
              <button class="button batch-refresh" :disabled="checkingConsent || launching" @click="load"><RefreshCw :size="14" aria-hidden="true" /> Refresh status</button>
              <button class="button button-primary" :disabled="!selectedOrderIds.length || checkingConsent || launching" @click="beginBatch"><Sparkles :size="15" aria-hidden="true" /> {{ checkingConsent && isBatch ? 'Checking orders…' : batchRunning ? 'Starting selected orders…' : `Run ${selectedOrderIds.length} selected in background` }}</button>
            </div>
          </div>
          <p v-if="selectedOrderIds.length" class="batch-hint">Each selected order starts a separate AI analysis and may incur provider charges. Actions still require approval.</p>
          <div v-if="batchResults.length" class="notice" role="status">
            <strong>Background launch results</strong>
            <ul><li v-for="result in batchResults" :key="result.orderId">{{ result.orderId }} · {{ result.message }} <RouterLink v-if="result.workflowId" class="text-button" :to="{ name: 'workflow-detail', params: { id: result.workflowId } }">Open workflow</RouterLink></li></ul>
          </div>
          <div v-if="!dashboard.atRiskOrders.length" class="card data-state">No stock or overdue-delivery risks were detected.</div>
          <div v-else class="risk-grid">
            <article v-for="order in dashboard.atRiskOrders" :key="order.id" class="card risk-order" :class="{ 'risk-order-selected': selectedOrderIds.includes(order.id) }">
              <div class="risk-order-top">
                <label v-if="!activeOrderWorkflows.has(order.id)" class="risk-selection"><input v-model="selectedOrderIds" type="checkbox" :value="order.id" :disabled="checkingConsent || launching" /><span>{{ selectedOrderIds.includes(order.id) ? 'Selected' : 'Select order' }}</span><span class="sr-only"> {{ order.id }}</span></label>
                <span v-else class="risk-active"><Activity :size="14" aria-hidden="true" /> Analysis active</span>
                <StatusBadge :status="order.status" />
              </div>
              <div class="risk-order-heading"><div><p class="eyebrow">ORDER</p><RouterLink class="risk-order-link" :to="{ name: 'order-detail', params: { id: order.id } }">{{ order.id }} <ArrowRight :size="14" aria-hidden="true" /></RouterLink><p class="risk-customer">{{ order.customer.name }}</p></div><span class="risk-item-count">{{ order.itemCount }} {{ order.itemCount === 1 ? 'item' : 'items' }}</span></div>
              <div class="risk-details">
                <div><Warehouse :size="15" aria-hidden="true" /><span><small>Primary warehouse</small><strong>{{ order.primaryWarehouse.name }}</strong></span></div>
                <div><CalendarClock :size="15" aria-hidden="true" /><span><small>Promised delivery</small><strong>{{ new Date(order.promisedDeliveryAt).toLocaleString() }}</strong></span></div>
              </div>
              <div class="risk-alert-heading"><AlertTriangle :size="15" aria-hidden="true" /> {{ order.risks.length }} {{ order.risks.length === 1 ? 'risk detected' : 'risks detected' }}</div>
              <ul class="risk-list">
                <li v-for="(risk, index) in order.risks" :key="`${risk.type}-${risk.productId ?? index}`">
                  <strong>{{ risk.type.replaceAll('_', ' ') }}</strong><span>{{ risk.description }}</span>
                  <span v-if="risk.productName && risk.requestedQuantity !== null" class="muted small">
                    {{ risk.productName }}: requested {{ risk.requestedQuantity }}, available {{ risk.availableQuantity ?? 'unverified' }}
                  </span>
                </li>
              </ul>
              <RouterLink v-if="activeOrderWorkflows.get(order.id)" class="button button-quiet risk-action" :to="{ name: 'workflow-detail', params: { id: activeOrderWorkflows.get(order.id)?.id } }">Open active workflow <ArrowRight :size="15" /></RouterLink>
              <button v-else class="button button-quiet risk-action" :disabled="checkingConsent || launching" @click="beginWorkflow(order.id)">
                <Sparkles :size="15" /> {{ selectedOrderId === order.id && checkingConsent ? 'Checking…' : 'Run AI analysis' }}
              </button>
            </article>
          </div>
        </section>

        <section class="dashboard-section">
          <div class="section-heading"><div><p class="eyebrow">RECENT ACTIVITY</p><h2>Recent orders</h2></div></div>
          <div v-if="!dashboard.recentOrders.length" class="card data-state">No orders are available.</div>
          <div v-else class="card data-card table-scroll">
            <table><thead><tr><th>ORDER</th><th>CUSTOMER</th><th>STATUS</th><th>ITEMS</th><th>PLACED</th><th></th></tr></thead>
              <tbody><tr v-for="order in dashboard.recentOrders" :key="order.id">
                <td><RouterLink class="table-link" :to="{ name: 'order-detail', params: { id: order.id } }">{{ order.id }}</RouterLink></td>
                <td>{{ order.customer.name }}</td><td><StatusBadge :status="order.status" /></td><td>{{ order.itemCount }}</td>
                <td>{{ new Date(order.placedAt).toLocaleDateString() }}</td>
                <td><RouterLink class="text-button" :to="{ name: 'order-detail', params: { id: order.id } }">View</RouterLink></td>
              </tr></tbody>
            </table>
          </div>
        </section>

        <section class="explore-grid dashboard-explore" aria-label="Explore workspace">
          <RouterLink class="card explore-card" to="/orders"><span class="metric-icon blue"><PackageCheck :size="20" /></span><div><h3>Orders</h3><p>See what's moving and explore order details.</p></div><ArrowRight class="explore-arrow" :size="19" /></RouterLink>
          <RouterLink class="card explore-card" to="/inventory"><span class="metric-icon cyan"><Boxes :size="20" /></span><div><h3>Inventory</h3><p>Get a clear picture of stock across warehouses.</p></div><ArrowRight class="explore-arrow" :size="19" /></RouterLink>
        </section>
      </template>
    </DataState>

    <WorkflowRerunDialog v-if="showRerun" :count="rerunCount" :batch="isBatch" :has-active-workflow="false" @close="showRerun = false" @confirm="confirmRerun" />
    <WorkflowLaunchDialog v-if="showConsent" :creating="launching" :create-error="createError" :create-uncertain="createUncertain" @close="closeConsent" @start="startWorkflow" @refresh="refreshAfterWorkflowError" />
  </div>
</template>
