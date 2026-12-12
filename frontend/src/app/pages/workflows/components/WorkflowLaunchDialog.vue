<script setup lang="ts">
import { ShieldAlert, Sparkles, X } from '@lucide/vue'
import { onMounted, ref } from 'vue'
import ConsentPanel from './ConsentPanel.vue'

const props = defineProps<{ creating: boolean; createError: string; createUncertain: boolean }>()
const emit = defineEmits<{ close: []; start: []; refresh: [] }>()
const dialog = ref<HTMLDialogElement | null>(null)
const consentActive = ref(false)
const consentBusy = ref(false)

function close() {
  if (props.creating || consentBusy.value) return
  dialog.value?.close()
}

function start() {
  if (!consentActive.value || consentBusy.value || props.creating || props.createUncertain) return
  emit('start')
}

onMounted(() => dialog.value?.showModal())
</script>

<template>
  <dialog ref="dialog" class="launch-dialog" aria-labelledby="launch-title" aria-describedby="launch-description" @cancel.prevent="close" @close="emit('close')">
    <div class="launch-dialog-header">
      <span class="launch-dialog-icon"><ShieldAlert :size="22" aria-hidden="true" /></span>
      <div class="launch-dialog-title">
        <p class="eyebrow">REVIEW BEFORE RUNNING</p>
        <h2 id="launch-title" tabindex="-1" autofocus>AI workflow configuration</h2>
        <p id="launch-description">Provider consent is required before starting this analysis. Review the details below.</p>
      </div>
      <button class="launch-dialog-close" type="button" aria-label="Close AI workflow configuration" :disabled="creating || consentBusy" @click="close"><X :size="19" /></button>
    </div>
    <div class="launch-dialog-body">
      <ConsentPanel manage-in-settings @status="consentActive = $event" @busy="consentBusy = $event" />
      <div class="launch-analysis-note"><Sparkles :size="17" aria-hidden="true" /><p>Analysis starts immediately and may incur provider charges. Recommendations do not reserve stock or execute actions.</p></div>
      <p v-if="createError" class="form-error" role="alert">{{ createError }} <button class="text-button" @click="emit('refresh')">Refresh order</button></p>
    </div>
    <div class="launch-dialog-footer">
      <button class="button button-quiet" :disabled="creating || consentBusy" @click="close">Cancel</button>
      <button class="button button-primary" :disabled="!consentActive || consentBusy || creating || createUncertain" @click="start">{{ creating ? 'Starting…' : 'Start AI analysis' }}</button>
    </div>
  </dialog>
</template>
