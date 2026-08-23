<script setup lang="ts">
const consent = useConsentStore()
const year = new Date().getFullYear()

const columns = [
  {
    title: 'Browse',
    links: [
      { to: '/movies', label: 'All titles' },
      { to: '/movies?sort=newest', label: 'New releases' },
      { to: '/movies?sort=rating', label: 'Top rated' },
      { to: '/premium', label: 'Premium' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { to: '/privacy', label: 'Privacy policy' },
      { to: '/terms', label: 'Terms of service' },
      { to: '/cookie-policy', label: 'Cookie policy' },
      { to: '/advertising', label: 'Advertising' },
    ],
  },
]
</script>

<template>
  <footer class="mt-16 border-t border-white/10 bg-ink-900/60">
    <div class="sb-container grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <div class="flex items-center gap-2">
          <span class="grid h-8 w-8 place-items-center rounded-lg bg-brand-500 font-black text-white">S</span>
          <span class="text-lg font-extrabold text-white">StreamBox</span>
        </div>
        <p class="mt-3 max-w-xs text-sm leading-relaxed text-slate-400">
          A streaming platform for content you own or have licensed. Every title in this demo
          catalogue is a placeholder; playback uses openly licensed sample streams.
        </p>
      </div>

      <div v-for="column in columns" :key="column.title">
        <h2 class="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
          {{ column.title }}
        </h2>
        <ul class="space-y-2">
          <li v-for="link in column.links" :key="link.to">
            <NuxtLink :to="link.to" class="text-sm text-slate-300 hover:text-white">
              {{ link.label }}
            </NuxtLink>
          </li>
        </ul>
      </div>

      <div>
        <h2 class="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Your choices</h2>
        <button
          type="button"
          class="text-sm text-slate-300 underline decoration-dotted hover:text-white"
          @click="consent.openPreferences()"
        >
          Manage cookie preferences
        </button>
        <p class="mt-3 text-xs text-slate-500">
          Advertising and analytics are only enabled with your consent.
        </p>
      </div>
    </div>

    <div class="sb-container flex flex-col gap-2 border-t border-white/5 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
      <p>© {{ year }} StreamBox. Demo project.</p>
      <p>Made with Nuxt, Fastify and PostgreSQL.</p>
    </div>
  </footer>
</template>
