<script setup lang="ts">
import { AlertTriangle, X } from '@lucide/vue'
import { onMounted, ref } from 'vue'

defineProps<{ count: number; hasActiveWorkflow: boolean; batch?: boolean }>()
const emit = defineEmits<{ close: []; confirm: [] }>()
const dialog = ref<HTMLDialogElement | null>(null)

function close() {
  dialog.value?.close()
}

onMounted(() => dialog.value?.showModal())
</script>

<template>
  <dialog ref="dialog" class="launch-dialog rerun-dialog" aria-labelledby="rerun-title" aria-describedby="rerun-description" @cancel.prevent="close" @close="emit('close')">
    <div class="launch-dialog-header">
      <span class="launch-dialog-icon"><AlertTriangle :size="22" aria-hidden="true" /></span>
      <div class="launch-dialog-title">
        <p class="eyebrow">EXISTING WORKFLOW HISTORY</p>
        <h2 id="rerun-title" tabindex="-1" autofocus>Run a new workflow?</h2>
        <p id="rerun-description">{{ batch ? `${count} selected ${count === 1 ? 'order has' : 'orders have'} previous workflow history.` : `This order already has ${count} ${count === 1 ? 'workflow' : 'workflows'}.` }} A new run creates a separate analysis and may incur provider charges.</p>
      </div>
      <button class="launch-dialog-close" type="button" aria-label="Close workflow confirmation" @click="close"><X :size="19" /></button>
    </div>
    <div class="launch-dialog-body">
      <div class="consent-warning"><AlertTriangle :size="20" aria-hidden="true" /><div>
        <strong>{{ hasActiveWorkflow ? 'An existing workflow is still active' : 'Previous results remain available' }}</strong>
        <p>{{ hasActiveWorkflow ? 'The server will not start another fulfillment workflow while one is active. Review its status in workflow history.' : 'Review workflow history if you want to inspect the earlier analysis before starting another run.' }}</p>
      </div></div>
    </div>
    <div class="launch-dialog-footer">
      <button class="button button-quiet" @click="close">Cancel</button>
      <button class="button button-primary" @click="emit('confirm')">Run new workflow</button>
    </div>
  </dialog>
</template>
