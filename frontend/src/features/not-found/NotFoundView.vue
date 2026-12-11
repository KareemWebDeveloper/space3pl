<script setup lang="ts">
import { RouterLink } from 'vue-router'
</script>

<template>
  <main class="grid min-h-screen place-items-center bg-slate-50 p-6">
    <div class="text-center">
      <p class="text-sm font-semibold text-[var(--color-brand)]">404</p>
      <h1 class="mt-2 text-2xl font-semibold text-[var(--color-ink)]">Page not found</h1>
      <RouterLink
        class="mt-5 inline-flex rounded-lg bg-[var(--color-brand)] px-4 py-2 text-sm font-medium text-white"
        to="/"
      >
        Return to overview
      </RouterLink>
    </div>
  </main>
</template>
