<script setup lang="ts">
import { ArrowRight, Check, Clock3, ShieldCheck } from '@lucide/vue'
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import DataState from '@/common/components/DataState.vue'
import PaginationControls from '@/common/components/PaginationControls.vue'
import StatusBadge from '@/common/components/StatusBadge.vue'
import type { Page } from '@/services/business'
import { decideApproval, executeApproval } from '@/app/pages/dashboard/dashboard.service'
import type { ApprovalDecision } from '@/app/pages/dashboard/dashboard.types'
import AgentFindings from '../components/AgentFindings.vue'
import ProposalSummary from '../components/ProposalSummary.vue'
import { isInventoryResult, isLogisticsResult } from '../workflow-results'
import { getProposalPreview, getWorkflow, getWorkflowEvents, workflowError } from '../workflows.service'
import type { ApprovalProposalPreview, WorkflowDetail, WorkflowEvent } from '../workflows.types'

const route = useRoute()
const workflow = ref<WorkflowDetail | null>(null)
const events = ref<Page<WorkflowEvent> | null>(null)
const eventPage = ref(1)
const loading = ref(true)
const eventLoading = ref(true)
const error = ref('')
const eventError = ref('')
const proposalPreview = ref<ApprovalProposalPreview | null>(null)
const proposalLoading = ref(false)
const proposalError = ref('')
const decisionNote = ref('')
const actionBusy = ref(false)
const actionError = ref('')
const actionMessage = ref('')
const actionNeedsRefresh = ref(false)
let controller: AbortController | undefined
let timer: ReturnType<typeof setTimeout> | undefined

const agents = computed(() => workflow.value?.steps.filter((step) =>
  step.stepKey === 'INVENTORY_ANALYSIS' || step.stepKey === 'LOGISTICS_ANALYSIS') ?? [])
const completed = computed(() => workflow.value?.steps.filter((step) => step.status === 'COMPLETED').length ?? 0)
const savedApproval = computed(() => workflow.value?.approvals?.[0] ?? null)
const inventoryResult = computed(() => {
  const output = workflow.value?.steps.find((step) => step.stepKey === 'INVENTORY_ANALYSIS' && step.status === 'COMPLETED')?.output
  return isInventoryResult(output) ? output : null
})
const logisticsResult = computed(() => {
  const output = workflow.value?.steps.find((step) => step.stepKey === 'LOGISTICS_ANALYSIS' && step.status === 'COMPLETED')?.output
  return isLogisticsResult(output) ? output : null
})

const strategy = computed(() => logisticsResult.value?.recommendation.strategy ?? null)
const shippingOption = computed(() => logisticsResult.value?.evidence.shippingOptions.find((o) => o.id === strategy.value?.shippingOptionId))
const estimate = computed(() => {
  const result = logisticsResult.value
  if (!result || !strategy.value) return null
  const selected = [
    ...result.evidence.transferRoutes.filter((r) => strategy.value?.transferRouteIds.includes(r.id)),
    ...(shippingOption.value ? [shippingOption.value] : []),
  ]
  const currencies = new Set(selected.map((o) => o.currency))
  if (!selected.length || currencies.size !== 1) return null
  const cents = selected.reduce((sum, o) => sum + o.costCents, 0)
  return { cost: `${[...currencies][0]} ${(cents / 100).toFixed(2)}`, hours: selected.reduce((sum, o) => sum + o.durationHours, 0) }
})

function routeLabel(id: string) {
  const route = logisticsResult.value?.evidence.transferRoutes.find((r) => r.id === id)
  return route ? `${route.originWarehouseId} → ${route.destinationWarehouseId} (${id})` : id
}

function eventDetail(event: WorkflowEvent): string {
  if (typeof event.metadata !== 'object' || event.metadata === null || Array.isArray(event.metadata)) return ''
  const metadata = event.metadata as Record<string, unknown>
  return [metadata.stepKey, metadata.tool, metadata.status, metadata.errorCode]
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.replaceAll('_', ' ')).join(' · ')
}

async function loadEvents(id: string, page: number, signal: AbortSignal) {
  eventLoading.value = !events.value
  eventError.value = ''
  try {
    const result = await getWorkflowEvents(id, page, signal)
    if (!signal.aborted && eventPage.value === page) events.value = result
  } catch (caught) {
    if (!signal.aborted && eventPage.value === page) eventError.value = workflowError(caught)
  } finally {
    if (!signal.aborted && eventPage.value === page) eventLoading.value = false
  }
}

async function refresh(id: string, signal: AbortSignal) {
  error.value = ''
  try {
    const result = await getWorkflow(id, signal)
    if (!signal.aborted) {
      workflow.value = result
      actionNeedsRefresh.value = false
    }
  } catch (caught) {
    if (!signal.aborted) error.value = workflowError(caught)
  } finally {
    if (!signal.aborted) loading.value = false
  }
  if (signal.aborted) return
  await loadEvents(id, eventPage.value, signal)
  if (!signal.aborted && (!workflow.value || !['COMPLETED', 'FAILED', 'CANCELLED', 'PAUSED', 'WAITING_FOR_APPROVAL', 'AWAITING_APPROVAL'].includes(workflow.value.status))) {
    timer = setTimeout(() => { void refresh(id, signal) }, 3000)
  }
}

async function loadProposalPreview() {
  if (!workflow.value || workflow.value.executionMode !== 'AI') return
  const request = controller
  proposalLoading.value = true
  proposalError.value = ''
  proposalPreview.value = null
  try {
    const result = await getProposalPreview(workflow.value.id, request?.signal)
    if (!request?.signal.aborted) proposalPreview.value = result
  } catch (caught) {
    if (!request?.signal.aborted) proposalError.value = workflowError(caught)
  } finally {
    if (!request?.signal.aborted) proposalLoading.value = false
  }
}

async function submitDecision(decision: ApprovalDecision, executeNow = false) {
  const approval = savedApproval.value
  const request = controller
  if (!approval || !workflow.value || !request || actionBusy.value || actionNeedsRefresh.value ||
      approval.status !== 'PENDING' || workflow.value.status !== 'WAITING_FOR_APPROVAL') return
  actionBusy.value = true
  actionError.value = ''
  actionMessage.value = ''
  actionNeedsRefresh.value = true
  try {
    await decideApproval(approval.id, decision, approval.proposalHash, decisionNote.value.trim() || undefined,
      decision === 'APPROVED' ? executeNow : undefined)
    if (request.signal.aborted) return
    decisionNote.value = ''
    actionMessage.value = decision === 'APPROVED'
      ? executeNow ? 'Approval recorded and simulated actions completed.' : 'Approval recorded. Simulated actions have not been executed.'
      : 'Proposal rejected.'
    await refresh(approval.workflowId, request.signal)
  } catch (caught) {
    if (!request.signal.aborted) actionError.value = `${workflowError(caught)} Refresh the workflow before retrying; the decision${executeNow ? ' or execution' : ''} may have been recorded.`
  } finally {
    if (!request.signal.aborted) actionBusy.value = false
  }
}

async function executeApproved() {
  const approval = savedApproval.value
  const request = controller
  if (!approval || !workflow.value || !request || actionBusy.value || actionNeedsRefresh.value ||
      approval.status !== 'APPROVED' || workflow.value.status !== 'PAUSED') return
  actionBusy.value = true
  actionError.value = ''
  actionMessage.value = ''
  actionNeedsRefresh.value = true
  try {
    await executeApproval(approval.id)
    if (request.signal.aborted) return
    actionMessage.value = 'Approved simulated actions completed.'
    await refresh(approval.workflowId, request.signal)
  } catch (caught) {
    if (!request.signal.aborted) actionError.value = `${workflowError(caught)} Refresh the workflow before retrying; execution may have completed.`
  } finally {
    if (!request.signal.aborted) actionBusy.value = false
  }
}

function refreshAfterAction() {
  if (controller && workflow.value && !actionBusy.value) {
    actionError.value = ''
    void refresh(workflow.value.id, controller.signal)
  }
}

function start() {
  controller?.abort()
  if (timer) clearTimeout(timer)
  controller = new AbortController()
  workflow.value = null
  proposalPreview.value = null
  proposalError.value = ''
  events.value = null
  eventPage.value = 1
  loading.value = true
  eventLoading.value = true
  eventError.value = ''
  decisionNote.value = ''
  actionBusy.value = false
  actionError.value = ''
  actionMessage.value = ''
  actionNeedsRefresh.value = false
  void refresh(String(route.params.id), controller.signal)
}

function changePage(page: number) {
  if (!controller) return
  eventPage.value = page
  events.value = null
  void loadEvents(String(route.params.id), page, controller.signal)
}

watch(() => route.params.id, start, { immediate: true })
onUnmounted(() => {
  controller?.abort()
  if (timer) clearTimeout(timer)
})
</script>

<template>
  <div class="page enter">
    <RouterLink v-if="workflow" class="back-link" :to="{ name: 'order-detail', params: { id: workflow.orderId } }">← Back to order</RouterLink>
    <DataState :loading="loading" :error="!workflow ? error : ''" @retry="start">
      <template v-if="workflow">
        <div class="page-heading"><div><p class="eyebrow">WORKFLOW MONITOR</p><div class="title-row"><h1>{{ workflow.name }}<span class="accent">.</span></h1><StatusBadge :status="workflow.status" /></div><p class="muted">{{ workflow.executionMode }} analysis · Order {{ workflow.orderId }} · {{ new Date(workflow.createdAt).toLocaleString() }}</p></div></div>
        <p v-if="error" class="form-error" role="alert">Updates unavailable: {{ error }} Displayed data may be stale. <button class="text-button" @click="start">Retry</button></p>
        <div class="workflow-layout">
          <div class="detail-main">
            <section class="card workflow-card">
              <p class="eyebrow">EXECUTION PROGRESS</p><h2>{{ completed }} of {{ workflow.steps.length }} steps completed</h2>
              <ol class="progress-list"><li v-for="step in workflow.steps" :key="step.id"><span>{{ step.stepKey.replaceAll('_', ' ') }}</span><StatusBadge :status="step.status" /></li></ol>
              <p v-if="workflow.status === 'FAILED'" class="form-error" role="alert">This workflow failed. Review the findings and timeline before starting a new workflow.</p>
              <p v-if="workflow.status === 'CANCELLED'" class="muted">This workflow was cancelled.</p>
              <p v-if="workflow.executionMode === 'AI' && workflow.status === 'COMPLETED' && !savedApproval" class="inline-warning">This was an analysis-only workflow. No approval was requested and no simulated actions were executed by this workflow. Start a new workflow from the order to request approval.</p>
              <p v-if="workflow.status === 'WAITING_FOR_APPROVAL' || workflow.status === 'AWAITING_APPROVAL'" class="inline-warning">Analysis is complete and waiting for an owner decision. Review the saved proposal below.</p>
              <p v-if="workflow.status === 'PAUSED'" class="muted">This workflow is paused. Review its current status and any pending approval before taking further action.</p>
            </section>
            <section v-if="savedApproval" class="card workflow-card">
              <div class="workflow-card-heading"><div><p class="eyebrow">SAVED APPROVAL PROPOSAL</p><h2>{{ savedApproval.title }}</h2></div><StatusBadge :status="savedApproval.status" /></div>
              <p class="muted">{{ savedApproval.description }}</p>
              <ProposalSummary :proposal="savedApproval.proposedActions" />
              <p v-if="savedApproval.decisionNote" class="muted small">Decision note: {{ savedApproval.decisionNote }}</p>
              <div class="approval-decision">
                <p v-if="actionMessage" class="notice" role="status">{{ actionMessage }}</p>
                <p v-if="actionError" class="form-error" role="alert">{{ actionError }}</p>
                <button v-if="actionNeedsRefresh && !actionBusy" class="button button-quiet" @click="refreshAfterAction">Refresh workflow status</button>
                <template v-if="savedApproval.status === 'PENDING' && workflow.status === 'WAITING_FOR_APPROVAL'">
                  <h3>Make a decision</h3>
                  <label class="approval-note-label" for="workflow-decision-note">Decision note (optional)</label>
                  <textarea id="workflow-decision-note" v-model="decisionNote" class="workflow-decision-note" maxlength="1000" rows="2" placeholder="Add context for the audit history"></textarea>
                  <div class="approval-actions">
                    <button class="button button-quiet" :disabled="actionBusy || actionNeedsRefresh" @click="submitDecision('REJECTED')">Reject proposal</button>
                    <button class="button button-quiet" :disabled="actionBusy || actionNeedsRefresh" @click="submitDecision('APPROVED')">Approve proposal</button>
                    <button class="button button-primary" :disabled="actionBusy || actionNeedsRefresh" @click="submitDecision('APPROVED', true)">{{ actionBusy ? 'Saving…' : 'Approve and execute simulated actions' }}</button>
                  </div>
                  <p class="muted small">Only owners can decide. Approve alone leaves the workflow paused; approve and execute immediately applies the simulated actions after server revalidation. Neither creates a shipment.</p>
                </template>
                <div v-else-if="savedApproval.status === 'APPROVED' && workflow.status === 'PAUSED'" class="approved-action-panel">
                  <div class="approved-action-heading">
                    <span class="approved-action-icon"><ShieldCheck :size="21" aria-hidden="true" /></span>
                    <div><p class="approved-action-eyebrow">OWNER ACTION</p><h3>Approved actions</h3><p>Your proposal is approved and ready for an owner to initiate simulated execution.</p></div>
                  </div>
                  <div class="approved-action-status">
                    <span><Check :size="15" aria-hidden="true" /> Approval recorded</span>
                    <span><Clock3 :size="15" aria-hidden="true" /> Awaiting execution</span>
                  </div>
                  <div class="approved-action-footer">
                    <div><strong>Before execution</strong><p>The server revalidates the approved proposal and current stock. This simulates stock actions; it does not create a shipment.</p></div>
                    <button class="button button-primary" :disabled="actionBusy || actionNeedsRefresh" @click="executeApproved">{{ actionBusy ? 'Executing…' : 'Execute approved simulated actions' }} <ArrowRight :size="15" aria-hidden="true" /></button>
                  </div>
                </div>
              </div>
            </section>
            <section v-if="workflow.executionMode === 'AI'" class="card workflow-card">
              <p class="eyebrow">RECOMMENDATION SUMMARY</p><h2>Proposed approach</h2>
              <p v-if="!inventoryResult && !logisticsResult" class="muted">No validated agent recommendations available yet.</p>
              <div v-if="inventoryResult" class="solution-group">
                <p class="solution-label">Inventory solution</p>
                <p v-if="!inventoryResult.recommendation.allocations.length" class="solution-empty">No inventory allocations proposed.</p>
                <ul v-else class="solution-tags">
                  <li v-for="allocation in inventoryResult.recommendation.allocations" :key="`${allocation.productId}-${allocation.warehouseId}`" class="solution-tag">
                    <span class="solution-qty">{{ allocation.quantity }}×</span> {{ allocation.productId }}<span class="solution-sep">from</span>{{ allocation.warehouseId }}
                  </li>
                </ul>
              </div>
              <div v-if="logisticsResult" class="solution-group">
                <p class="solution-label">Logistics solution</p>
                <p v-if="!strategy" class="solution-empty">No fulfillment strategy was proposed.</p>
                <template v-else>
                  <ul class="solution-tags">
                    <li class="solution-tag solution-tag-primary"><span class="solution-sep">Ship via</span>{{ shippingOption ? `${shippingOption.serviceName} (${strategy.shippingOptionId})` : strategy.shippingOptionId }}</li>
                    <li v-for="routeId in strategy.transferRouteIds" :key="routeId" class="solution-tag"><span class="solution-sep">Transfer</span>{{ routeLabel(routeId) }}</li>
                    <li v-if="!strategy.transferRouteIds.length" class="solution-tag solution-tag-muted">No transfers needed</li>
                  </ul>
                  <dl v-if="estimate" class="solution-estimate">
                    <div><dt>Estimated cost</dt><dd>{{ estimate.cost }}</dd></div>
                    <div><dt>Estimated duration</dt><dd>{{ estimate.hours }} hours</dd></div>
                  </dl>
                </template>
              </div>
              <p class="muted small">Estimates sum the recommended options' recorded values and are not a guaranteed delivery date. See agent findings below for evidence and explanations.</p>
            </section>
            <section v-if="workflow.executionMode === 'AI' && workflow.status === 'COMPLETED' && !savedApproval" class="card workflow-card">
              <p class="eyebrow">FULFILLMENT PROPOSAL</p><h2>Review current options</h2>
              <p class="muted">Preview is read-only and reflects current stock and route data. It does not create an approval.</p>
              <button v-if="!proposalPreview" class="button button-quiet" aria-label="Preview proposed actions" :disabled="proposalLoading" @click="loadProposalPreview">
                {{ proposalLoading ? 'Loading preview…' : 'Preview proposed actions' }}
              </button>
              <p v-if="proposalError" class="form-error" role="alert">{{ proposalError }} <button class="text-button" @click="loadProposalPreview">Retry</button></p>
              <DataState v-if="proposalPreview?.status === 'PROPOSAL_PREVIEW'" :loading="false">
                <ProposalSummary :proposal="proposalPreview.proposal" />
                <p class="muted small">Preview hash: <code>{{ proposalPreview.proposalHash }}</code></p>
              </DataState>
              <p v-else-if="proposalPreview?.status === 'REVIEW_REQUIRED'" class="inline-warning">
                This proposal needs a new review: {{ proposalPreview.reason.replaceAll('_', ' ').toLowerCase() }}.
              </p>
            </section>
            <AgentFindings v-for="step in agents" :key="step.id" :step="step" :mode="workflow.executionMode" />
            <section class="card workflow-card">
              <p class="eyebrow">INTERPRETING THIS ANALYSIS</p><h2>Assumptions and risks</h2>
              <p>Recommendations are proposals based on recorded data, not reservations or completed actions. Stock and routes can change.</p>
              <p>Validation does not establish optimality or guarantee delivery by the promised date. Confirm current conditions before taking action.</p>
              <p class="muted small">The agents do not provide a separate structured list of assumptions or risks.</p>
            </section>
          </div>
          <aside class="card workflow-card timeline">
            <p class="eyebrow">PERSISTED HISTORY</p><h2>Workflow timeline</h2><p class="muted small">Newest events first.</p>
            <p v-if="eventError && events" class="form-error" role="alert">Timeline update failed: {{ eventError }} <button class="text-button" @click="changePage(eventPage)">Retry</button></p>
            <DataState :loading="eventLoading" :error="!events ? eventError : ''" :empty="!!events && !events.data.length" empty-message="No events recorded." @retry="changePage(eventPage)">
              <ol v-if="events" class="timeline-list"><li v-for="event in events.data" :key="event.id"><strong>{{ event.message }}</strong><span v-if="event.agent">{{ event.agent.name }}</span><span v-if="eventDetail(event)">{{ eventDetail(event) }}</span><time :datetime="event.createdAt">{{ new Date(event.createdAt).toLocaleString() }}</time></li></ol>
            </DataState>
            <PaginationControls v-if="events" :page="events.page" :limit="events.limit" :total="events.total" @change="changePage" />
          </aside>
        </div>
      </template>
    </DataState>
  </div>
</template>
