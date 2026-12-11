<template>
  <section aria-labelledby="welcome-heading">
    <p class="text-sm font-medium text-[var(--color-brand)]">SPACE3PL WORKSPACE</p>
    <h1
      id="welcome-heading"
      class="mt-2 text-2xl font-semibold tracking-tight text-[var(--color-ink)] md:text-3xl"
    >
      Your operations, in one place.
    </h1>
    <p class="mt-2 max-w-2xl text-sm leading-6 text-[var(--color-muted)]">
      The frontend foundation is ready. Connect the backend to bring your orders,
      inventory, agents, and workflows into this workspace.
    </p>

    <div class="mt-8 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center md:p-12">
      <div class="mx-auto flex size-12 items-center justify-center rounded-xl bg-blue-50 text-[var(--color-brand)]">
        <span class="text-lg font-semibold" aria-hidden="true">S</span>
      </div>
      <h2 class="mt-4 text-base font-semibold text-[var(--color-ink)]">No operational data yet</h2>
      <p class="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--color-muted)]">
        Once the API is configured, your latest operational activity will appear here.
      </p>
    </div>
  </section>
</template>
