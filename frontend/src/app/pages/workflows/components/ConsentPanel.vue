<script setup lang="ts">
import { AlertTriangle, Database, LockKeyhole, ShieldAlert } from '@lucide/vue'
import { onMounted, onUnmounted, ref } from 'vue'
import DataState from '@/common/components/DataState.vue'
import { getConsent, grantConsent, revokeConsent, workflowError } from '../workflows.service'
import type { AiConsent } from '../workflows.types'

defineProps<{ manageInSettings?: boolean }>()
const emit = defineEmits<{ status: [active: boolean]; busy: [saving: boolean] }>()
const consent = ref<AiConsent | null>(null)
const loading = ref(false)
const saving = ref(false)
const confirmed = ref(false)
const revokeConfirmed = ref(false)
const error = ref('')
const actionError = ref('')
let controller: AbortController | undefined

async function load() {
  controller?.abort()
  const request = new AbortController()
  controller = request
  loading.value = true
  error.value = ''
  emit('status', false)
  try {
    const result = await getConsent(request.signal)
    if (!request.signal.aborted) {
      consent.value = result
      emit('status', result.active)
    }
  } catch (caught) {
    if (!request.signal.aborted) {
      consent.value = null
      emit('status', false)
      error.value = workflowError(caught)
    }
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}

async function change(action: 'grant' | 'revoke') {
  if (saving.value || !consent.value || (action === 'grant' && !confirmed.value) ||
      (action === 'revoke' && !revokeConfirmed.value)) return
  saving.value = true
  emit('busy', true)
  actionError.value = ''
  try {
    if (action === 'grant') await grantConsent(consent.value.policyVersion)
    else await revokeConsent()
    confirmed.value = false
    revokeConfirmed.value = false
    await load()
  } catch (caught) {
    actionError.value = `${workflowError(caught)} Refresh consent status before trying again.`
    await load()
  } finally {
    saving.value = false
    emit('busy', false)
  }
}

onMounted(load)
onUnmounted(() => controller?.abort())
</script>

<template>
  <section class="consent-panel" aria-labelledby="consent-title">
    <DataState :loading="loading" :error="error" @retry="load">
      <template v-if="consent">
        <div class="consent-status-row">
          <div><p class="eyebrow">WORKSPACE CONSENT</p><h2 id="consent-title">Provider data sharing</h2><p class="consent-provider">{{ consent.provider }} · policy version {{ consent.policyVersion }}</p></div>
          <span class="consent-status" :class="{ 'consent-status-active': consent.active }">Status: {{ consent.active ? 'Active' : 'Not active' }}</span>
        </div>
        <div class="consent-warning"><ShieldAlert :size="20" aria-hidden="true" /><div><strong>Important: review before continuing</strong><p>AI analysis sends business information to an external provider. Consent applies to this workspace.</p></div></div>
        <div class="consent-facts">
          <div class="consent-fact"><span class="consent-fact-icon"><Database :size="17" aria-hidden="true" /></span><div><h3>Information shared</h3><p>{{ consent.dataShared }}</p></div></div>
          <div class="consent-fact"><span class="consent-fact-icon"><LockKeyhole :size="17" aria-hidden="true" /></span><div><h3>Information excluded</h3><p>{{ consent.exclusions }}</p></div></div>
          <div class="consent-fact"><span class="consent-fact-icon consent-fact-icon-warning"><AlertTriangle :size="17" aria-hidden="true" /></span><div><h3>Retention and processing</h3><p>{{ consent.retentionNotice }}</p></div></div>
        </div>
        <p v-if="!manageInSettings" class="consent-revocation-note">Revoking consent may interrupt running AI workflows and cannot recall data already sent to the provider.</p>
        <p v-if="actionError" class="form-error" role="alert">{{ actionError }}</p>
        <template v-if="!consent.active && !consent.grant">
          <label class="consent-check"><input v-model="confirmed" type="checkbox" /> I have reviewed the provider data-sharing and retention information above.</label>
          <button class="button button-primary" :disabled="saving || !confirmed" @click="change('grant')">{{ saving ? 'Saving…' : 'Grant consent' }}</button>
        </template>
        <template v-else-if="consent.grant">
          <p v-if="!consent.active" class="form-error">The existing grant is no longer valid. Revoke it before granting consent again.</p>
          <p class="muted small">Granted {{ new Date(consent.grant.grantedAt).toLocaleString() }} by {{ consent.grant.grantedById }}.</p>
          <RouterLink v-if="manageInSettings" class="consent-settings-link" :to="{ name: 'ai-consent' }">Manage AI configuration</RouterLink>
          <template v-else>
            <label class="consent-check"><input v-model="revokeConfirmed" type="checkbox" /> I understand revocation can interrupt running AI workflows.</label>
            <button class="button button-quiet" :disabled="saving || !revokeConfirmed" @click="change('revoke')">{{ saving ? 'Saving…' : 'Revoke consent' }}</button>
          </template>
        </template>
        <p v-else class="form-error" role="alert">The server returned an invalid consent status. Refresh before continuing.</p>
      </template>
    </DataState>
  </section>
</template>
