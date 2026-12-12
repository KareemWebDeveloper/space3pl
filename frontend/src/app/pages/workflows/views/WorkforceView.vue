<script setup lang="ts">
import { Activity, ArrowRight, Boxes, ClipboardCheck, RefreshCw, Route, Sparkles } from '@lucide/vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import DataState from '@/common/components/DataState.vue'
import PaginationControls from '@/common/components/PaginationControls.vue'
import StatusBadge from '@/common/components/StatusBadge.vue'
import { errorMessage } from '@/services/api'
import { usePagedResource } from '@/services/usePagedResource'
import { getDashboard } from '@/app/pages/dashboard/dashboard.service'
import type { DashboardData } from '@/app/pages/dashboard/dashboard.types'
import { getWorkflows } from '../workflows.service'
import AgentConfiguration from '../components/AgentConfiguration.vue'

const dashboard = ref<DashboardData | null>(null)
const overviewLoading = ref(true)
const overviewError = ref('')
let controller: AbortController | undefined
const { page, limit, result, loading, error, load } = usePagedResource(getWorkflows, () => [])
const activeWorkflows = computed(() => {
  const pendingWorkflowIds = new Set((dashboard.value?.pendingApprovals ?? []).map((approval) => approval.workflowId))
  return (dashboard.value?.activeWorkflows ?? []).filter((workflow) => !pendingWorkflowIds.has(workflow.id))
})
const hasRunningWorkflow = computed(() =>
  (dashboard.value?.activeWorkflows.some((workflow) => workflow.status === 'RUNNING') ?? false) ||
  (result.value?.data.some((workflow) => workflow.status === 'RUNNING') ?? false))

async function loadOverview() {
  controller?.abort()
  const request = new AbortController()
  controller = request
  overviewLoading.value = true
  overviewError.value = ''
  try {
    const data = await getDashboard(request.signal)
    if (!request.signal.aborted) dashboard.value = data
  } catch (caught) {
    if (!request.signal.aborted) overviewError.value = errorMessage(caught)
  } finally {
    if (!request.signal.aborted) overviewLoading.value = false
  }
}

function refresh() {
  void loadOverview()
  void load()
}

watch([hasRunningWorkflow, overviewLoading, loading], ([running, overviewBusy, historyBusy], _previous, onCleanup) => {
  if (!running || overviewBusy || historyBusy) return
  const timer = setTimeout(refresh, 20_000)
  onCleanup(() => clearTimeout(timer))
})

function label(value: string) {
  return value.replaceAll('_', ' ').toLowerCase()
}

function date(value: string) {
  return new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

onMounted(() => { void loadOverview() })
onUnmounted(() => controller?.abort())
</script>

<template>
  <div class="page enter workforce-page">
    <div class="page-heading workforce-heading">
      <div>
        <p class="eyebrow"><Sparkles :size="13" aria-hidden="true" /> YOUR AI WORKFORCE</p>
        <h1>AI Workforce Manager<span class="accent">.</span></h1>
        <p class="muted">Meet your agents and keep every workflow moving.</p>
      </div>
      <button class="button button-quiet" :disabled="overviewLoading || loading" @click="refresh"><RefreshCw :size="15" /> Refresh</button>
    </div>

    <section class="workforce-intro">
      <div>
        <p class="workforce-kicker"><Sparkles :size="14" aria-hidden="true" /> INTELLIGENCE, WITH OVERSIGHT</p>
        <h2>A team built around your operations.</h2>
        <p>Your agents investigate inventory and logistics together. You stay in control of sensitive actions.</p>
        <RouterLink class="intro-link" :to="{ name: 'ai-consent' }">AI configuration <ArrowRight :size="15" /></RouterLink>
      </div>
      <div class="intro-symbol" aria-hidden="true"><span><Boxes :size="22" /></span><span class="intro-line"></span><span><Sparkles :size="25" /></span><span class="intro-line"></span><span><Route :size="22" /></span></div>
    </section>

    <div class="section-heading"><div><p class="eyebrow">YOUR SPECIALISTS</p><h2>Meet the agents</h2></div></div>
    <AgentConfiguration />

    <div class="section-heading"><div><p class="eyebrow">WORK IN MOTION</p><h2>Workflow overview</h2></div></div>
    <p class="workforce-note">Dashboard summary: up to 10 active workflows and 10 pending approvals. When a displayed workflow is running, this page refreshes every 20 seconds; otherwise, refresh manually.</p>
    <DataState :loading="overviewLoading" :error="overviewError" @retry="loadOverview">
      <div class="overview-grid">
        <section class="card queue-card" aria-labelledby="active-heading">
          <div class="queue-heading"><span class="queue-icon blue"><Activity :size="18" /></span><div><h3 id="active-heading">Active workflows</h3><p>In progress or paused</p></div><span class="queue-count">{{ activeWorkflows.length }}</span></div>
          <p v-if="!activeWorkflows.length" class="queue-empty">No active workflows in this snapshot.</p>
          <ul v-else class="queue-list">
            <li v-for="workflow in activeWorkflows" :key="workflow.id">
              <RouterLink :to="{ name: 'workflow-detail', params: { id: workflow.id } }" class="queue-link">
                <span class="queue-copy"><strong>{{ workflow.name }}</strong><small>Order {{ workflow.orderId }}<template v-if="workflow.currentStep"> · {{ label(workflow.currentStep) }}</template></small></span>
                <StatusBadge :status="workflow.status" /><ArrowRight :size="15" aria-hidden="true" />
              </RouterLink>
            </li>
          </ul>
        </section>
        <section class="card queue-card" aria-labelledby="review-heading">
          <div class="queue-heading"><span class="queue-icon review-icon"><ClipboardCheck :size="18" /></span><div><h3 id="review-heading">Needs review</h3><p>Proposals awaiting a decision</p></div><span class="queue-count">{{ dashboard?.pendingApprovals.length ?? 0 }}</span></div>
          <p v-if="!dashboard?.pendingApprovals.length" class="queue-empty">No pending approvals in this snapshot.</p>
          <ul v-else class="queue-list">
            <li v-for="approval in dashboard.pendingApprovals" :key="approval.id">
              <RouterLink :to="{ name: 'workflow-detail', params: { id: approval.workflowId } }" class="queue-link">
                <span class="queue-copy"><strong>{{ approval.title }}</strong><small>Order {{ approval.orderId }}</small></span>
                <StatusBadge :status="approval.status" /><ArrowRight :size="15" aria-hidden="true" />
              </RouterLink>
            </li>
          </ul>
        </section>
      </div>
    </DataState>

    <div class="section-heading"><div><p class="eyebrow">THE FULL PICTURE</p><h2>Workflow history</h2></div></div>
    <section class="card data-card" aria-label="Workflow history">
      <div class="history-heading"><div><h3>All workflows</h3><p>Browse every run, including deterministic workflows and completed investigations.</p></div><RouterLink class="history-link" :to="{ name: 'dashboard' }">Go to overview <ArrowRight :size="14" /></RouterLink></div>
      <DataState :loading="loading" :error="error" :empty="!result?.data.length" empty-message="No workflows found on this page." @retry="load">
        <div class="table-scroll"><table><thead><tr><th>WORKFLOW</th><th>ORDER</th><th>MODE</th><th>STATUS</th><th>CREATED</th><th><span class="sr-only">Details</span></th></tr></thead><tbody>
          <tr v-for="workflow in result?.data" :key="workflow.id">
            <td><RouterLink class="table-link" :to="{ name: 'workflow-detail', params: { id: workflow.id } }">{{ workflow.name }}</RouterLink><div class="history-id">{{ workflow.id }}</div></td>
            <td>{{ workflow.orderId }}</td><td>{{ workflow.executionMode === 'AI' ? 'AI' : 'Deterministic' }}</td><td><StatusBadge :status="workflow.status" /></td><td>{{ date(workflow.createdAt) }}</td>
            <td><RouterLink class="icon-link" :to="{ name: 'workflow-detail', params: { id: workflow.id } }" :aria-label="`Open workflow ${workflow.id}`"><ArrowRight :size="16" /></RouterLink></td>
          </tr>
        </tbody></table></div>
      </DataState>
      <PaginationControls v-if="result" :page="page" :limit="limit" :total="result.total" @change="page = $event" />
    </section>
  </div>
</template>

<style scoped>
.workforce-heading .eyebrow { display: flex; align-items: center; gap: 7px; color: #6471d6; }
.workforce-intro { display: flex; align-items: center; justify-content: space-between; gap: 25px; overflow: hidden; border-radius: 16px; padding: 29px 34px; background: radial-gradient(circle at 85% 50%, #425aab, transparent 38%), linear-gradient(110deg, #17244e, #263c83); color: white; }
.workforce-kicker { display: flex; align-items: center; gap: 7px; color: #bac8ff; font-size: .62rem; font-weight: 750; letter-spacing: .12em; }
.workforce-intro h2 { margin: 13px 0 8px; font-size: clamp(1.3rem, 2vw, 1.8rem); font-weight: 650; letter-spacing: -.04em; }
.workforce-intro p:not(.workforce-kicker) { max-width: 520px; color: #bdc9e8; font-size: .8rem; line-height: 1.6; }
.intro-link { display: inline-flex; align-items: center; gap: 8px; margin-top: 17px; color: white; font-size: .76rem; font-weight: 700; }
.intro-link:hover { text-decoration: underline; }
.intro-symbol { display: flex; align-items: center; flex-shrink: 0; padding-right: 22px; }
.intro-symbol span:not(.intro-line) { display: grid; width: 52px; height: 52px; place-items: center; border: 1px solid #b5c5ff50; border-radius: 16px; background: #91a4ff25; color: #d3ddff; }
.intro-symbol .intro-line { width: 28px; border-top: 1px dashed #b5c5ff80; }
.workforce-note { margin: -7px 0 16px; color: #8491a8; font-size: .73rem; line-height: 1.5; }
.overview-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.queue-icon { display: grid; flex: 0 0 auto; place-items: center; border-radius: 12px; }
.queue-card { min-width: 0; overflow: hidden; }.queue-heading { display: flex; align-items: center; gap: 12px; padding: 20px; }.queue-icon { width: 38px; height: 38px; }.review-icon { background: #fff6e8; color: #bc8539; }.queue-heading h3,.history-heading h3 { font-size: .88rem; font-weight: 700; }.queue-heading p,.history-heading p { margin-top: 4px; color: #93a0b2; font-size: .72rem; }.queue-count { margin-left: auto; border-radius: 20px; background: #f4f6fb; padding: 4px 9px; color: #748199; font-size: .72rem; font-weight: 700; }.queue-list { list-style: none; margin: 0; padding: 0 20px 10px; }.queue-list li { border-top: 1px solid #edf0f6; }.queue-link { display: flex; align-items: center; gap: 10px; padding: 14px 0; color: #92a0b4; }.queue-link:hover strong { color: #5263e7; }.queue-copy { min-width: 0; flex: 1; }.queue-copy strong,.queue-copy small { display: block; overflow-wrap: anywhere; }.queue-copy strong { color: #35425e; font-size: .77rem; }.queue-copy small { margin-top: 4px; color: #95a1b4; font-size: .68rem; }.queue-empty { padding: 17px 20px 25px; border-top: 1px solid #edf0f6; color: #93a0b2; font-size: .76rem; }
.history-heading { display: flex; justify-content: space-between; align-items: center; gap: 15px; padding: 23px 24px; }.history-link { display: inline-flex; align-items: center; gap: 6px; color: #5263e7; font-size: .73rem; font-weight: 650; white-space: nowrap; }.history-id { margin-top: 4px; color: #a0aabb; font-size: .67rem; }
@media (max-width: 850px) { .intro-symbol { display: none; } }
@media (max-width: 700px) { .overview-grid { grid-template-columns: 1fr; }.workforce-heading,.history-heading { align-items: flex-start; flex-direction: column; }.workforce-intro { padding: 25px; } }
</style>
