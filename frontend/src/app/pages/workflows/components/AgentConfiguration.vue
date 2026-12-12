<script setup lang="ts">
import axios from 'axios'
import { onMounted, onUnmounted, ref } from 'vue'
import DataState from '@/common/components/DataState.vue'
import { errorMessage } from '@/services/api'
import { getAgentInstructions, saveAgentInstructions, type AgentInstructions } from '../agent-instructions.service'

const agents = ref<AgentInstructions[]>([])
const drafts = ref<Record<string, string>>({})
const canEdit = ref(false)
const loading = ref(true)
const error = ref('')
const saving = ref('')
const saveError = ref('')
const message = ref('')
const needsRefresh = ref(false)
let controller: AbortController | undefined
let mounted = true

async function load() {
  controller?.abort()
  const request = new AbortController()
  controller = request
  loading.value = true
  error.value = ''
  try {
    const response = await getAgentInstructions(request.signal)
    if (request.signal.aborted) return
    agents.value = response.agents
    drafts.value = Object.fromEntries(response.agents.map((agent) => [agent.id, agent.instruction]))
    canEdit.value = response.canEdit
    needsRefresh.value = false
    saveError.value = ''
    message.value = ''
  } catch (caught) {
    if (!request.signal.aborted) error.value = errorMessage(caught)
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}

async function save(agent: AgentInstructions) {
  const instruction = drafts.value[agent.id]?.trim()
  if (!canEdit.value || saving.value || needsRefresh.value || !instruction || instruction.length > 4000) return
  saving.value = agent.id
  saveError.value = ''
  message.value = ''
  try {
    const updated = await saveAgentInstructions(agent, instruction)
    if (!mounted) return
    agents.value = agents.value.map((item) => item.id === updated.id ? updated : item)
    drafts.value[updated.id] = updated.instruction
    message.value = `${updated.name} instructions saved for new workflows.`
  } catch (caught) {
    if (!mounted) return
    needsRefresh.value = true
    saveError.value = axios.isAxiosError(caught) && caught.response?.status === 409
      ? 'Instructions changed elsewhere. Reload before saving.'
      : `${errorMessage(caught)} The save may have been recorded. Reload before retrying.`
  } finally {
    if (mounted) saving.value = ''
  }
}

onMounted(() => { void load() })
onUnmounted(() => { mounted = false; controller?.abort() })
</script>

<template>
  <div>
    <p class="workforce-note">Instructions apply to new workflows. Built-in safety rules, validation, and approval requirements remain in force. Do not include secrets or personal data.</p>
    <DataState :loading="loading" :error="error" @retry="load">
      <p v-if="!canEdit" class="config-notice">Only owners can edit agent instructions.</p>
      <p v-if="message" class="config-notice" role="status">{{ message }}</p>
      <div v-if="saveError" class="config-error" role="alert">{{ saveError }} <button class="text-button" type="button" @click="load">Reload instructions</button> (unsaved edits will be discarded).</div>
      <div class="agent-grid">
        <article v-for="agent in agents" :key="agent.id" class="card agent-card">
          <div class="agent-top">
            <div class="agent-avatar" :class="{ logistics: agent.role === 'LOGISTICS' }" aria-hidden="true">
              <svg viewBox="0 0 120 100" fill="none">
                <circle cx="60" cy="50" r="44" fill="currentColor" opacity=".09" />
                <path d="M60 14v10M53 14h14" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
                <rect x="29" y="24" width="62" height="48" rx="17" fill="white" stroke="currentColor" stroke-width="3" />
                <rect x="38" y="35" width="44" height="20" rx="9" fill="currentColor" opacity=".14" />
                <circle cx="49" cy="45" r="4" fill="currentColor" /><circle cx="71" cy="45" r="4" fill="currentColor" />
                <path d="M52 62c5 4 11 4 16 0M24 39v17M96 39v17M45 79h30" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
              </svg>
            </div>
            <span class="agent-tag">{{ agent.role === 'INVENTORY' ? '01 / INVENTORY' : '02 / LOGISTICS' }}</span>
          </div>
          <h3>{{ agent.name }}</h3>
          <p>{{ agent.role === 'INVENTORY' ? 'Investigates stock and recommends inventory allocations.' : 'Evaluates transfer routes and shipping options.' }}</p>
          <form @submit.prevent="save(agent)">
            <label :for="`instruction-${agent.id}`">Agent instructions</label>
            <textarea :id="`instruction-${agent.id}`" v-model="drafts[agent.id]" :readonly="!canEdit" :disabled="!!saving || needsRefresh" maxlength="4000" rows="7"></textarea>
            <div class="field-meta"><span>Version {{ agent.version }}</span><span>{{ drafts[agent.id]?.length ?? 0 }} / 4000</span></div>
            <div v-if="canEdit" class="agent-actions">
              <button type="button" class="button button-quiet" :disabled="!!saving || needsRefresh" @click="drafts[agent.id] = agent.defaultInstruction">Use default</button>
              <button type="submit" class="button button-primary" :disabled="!!saving || needsRefresh || !drafts[agent.id]?.trim() || drafts[agent.id]?.trim() === agent.instruction">{{ saving === agent.id ? 'Saving...' : 'Save instructions' }}</button>
            </div>
          </form>
        </article>
      </div>
    </DataState>
  </div>
</template>

<style scoped>
.workforce-note { margin: -7px 0 16px; color: #78869d; font-size: .73rem; line-height: 1.6; }
.config-notice,.config-error { margin: 0 0 14px; padding: 11px 14px; border-radius: 9px; font-size: .76rem; line-height: 1.5; }.config-notice { background: #eff3ff; color: #4658ad; }.config-error { background: #fff1f1; color: #a43742; }
.agent-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }.agent-card { min-width: 0; padding: 22px; }.agent-top { display: flex; justify-content: space-between; align-items: start; }.agent-avatar { width: 110px; height: 92px; border-radius: 16px; background: #f2f4ff; color: #6373df; }.agent-avatar.logistics { background: #edf9f7; color: #4aab9a; }.agent-avatar svg { display: block; width: 100%; height: 100%; }.agent-tag { color: #929fb2; font-size: .62rem; font-weight: 750; letter-spacing: .08em; }
.agent-card h3 { margin: 16px 0 6px; font-size: .97rem; font-weight: 700; }.agent-card > p { min-height: 38px; color: #78869d; font-size: .78rem; line-height: 1.6; }.agent-card form { margin-top: 17px; }.agent-card label { display: block; margin-bottom: 8px; color: #44516a; font-size: .75rem; font-weight: 700; }.agent-card textarea { display: block; width: 100%; min-height: 150px; resize: vertical; border: 1px solid #dfe5f0; border-radius: 9px; padding: 11px; background: #fafbfe; color: #34425c; font: inherit; font-size: .76rem; line-height: 1.55; }.agent-card textarea:read-only { color: #68758a; }.field-meta { display: flex; justify-content: space-between; margin-top: 7px; color: #8995a8; font-size: .68rem; }.agent-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
@media (max-width: 700px) { .agent-grid { grid-template-columns: 1fr; } }
</style>
