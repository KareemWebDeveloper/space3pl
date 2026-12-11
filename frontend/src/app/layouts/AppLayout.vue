<script setup lang="ts">
import { LayoutDashboard, PanelLeftClose } from '@lucide/vue'
</script>

<template>
  <div class="min-h-screen md:flex">
    <aside
      class="flex w-full shrink-0 flex-col border-b border-[var(--color-border)] bg-white md:min-h-screen md:w-64 md:border-r md:border-b-0"
    >
      <div class="flex h-16 items-center gap-3 border-b border-[var(--color-border)] px-5">
        <div
          class="flex size-9 items-center justify-center rounded-xl bg-[var(--color-brand)] text-sm font-bold text-white"
          aria-hidden="true"
        >
          S
        </div>
        <div>
          <p class="text-sm font-semibold tracking-tight text-[var(--color-ink)]">Space3PL</p>
          <p class="text-xs text-[var(--color-muted)]">Operations workspace</p>
        </div>
        <PanelLeftClose class="ml-auto hidden size-4 text-slate-400 md:block" aria-hidden="true" />
      </div>

      <nav class="p-3" aria-label="Main navigation">
        <RouterLink
          to="/"
          class="flex items-center gap-3 rounded-lg bg-blue-50 px-3 py-2.5 text-sm font-medium text-[var(--color-brand)]"
          aria-current="page"
        >
          <LayoutDashboard class="size-[18px]" aria-hidden="true" />
          Overview
        </RouterLink>
      </nav>

      <div class="mt-auto hidden border-t border-[var(--color-border)] p-4 text-xs leading-5 text-[var(--color-muted)] md:block">
        Workforce and operations management
      </div>
    </aside>

    <div class="min-w-0 flex-1">
      <header
        class="flex h-16 items-center justify-between border-b border-[var(--color-border)] bg-white px-5 md:px-8"
      >
        <p class="text-sm font-medium text-[var(--color-ink)]">Overview</p>
        <span class="rounded-full border border-[var(--color-border)] px-3 py-1 text-xs text-[var(--color-muted)]">
          Workspace setup
        </span>
      </header>
      <main class="mx-auto w-full max-w-7xl p-5 md:p-8">
        <RouterView />
      </main>
    </div>
  </div>
</template>
