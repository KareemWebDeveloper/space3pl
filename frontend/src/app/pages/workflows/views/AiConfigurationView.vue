<script setup lang="ts">
import { ShieldCheck } from '@lucide/vue'
import ConsentPanel from '../components/ConsentPanel.vue'
</script>

<template>
  <div class="page enter">
    <div class="page-heading"><div><p class="eyebrow">WORKSPACE SETTINGS</p><h1>AI configuration<span class="accent">.</span></h1><p class="muted">Control how AI workflows share your workspace data.</p></div></div>
    <div class="configuration-intro"><ShieldCheck :size="21" aria-hidden="true" /><div><strong>You're in control of data sharing</strong><p>Review the provider policy, grant or revoke consent, and return here whenever your preferences change. AI execution also requires server configuration.</p></div></div>
    <section class="card consent-page"><ConsentPanel /></section>
  </div>
</template>
