<script setup lang="ts">
const auth = useAuthStore()
const route = useRoute()
const config = useRuntimeConfig()
const navOpen = ref(false)

const links = computed(() =>
  [
    { to: '/', label: 'Dashboard', icon: 'grid' },
    { to: '/movies', label: 'Catalogue', icon: 'film' },
    { to: '/genres', label: 'Genres', icon: 'tag' },
    { to: '/advertising', label: 'Advertising', icon: 'megaphone' },
    ...(auth.canManageUsers ? [{ to: '/users', label: 'Users', icon: 'users' }] : []),
    ...(auth.canManageUsers ? [{ to: '/audit', label: 'Audit log', icon: 'list' }] : []),
  ].filter(Boolean),
)

function isActive(to: string) {
  return to === '/' ? route.path === '/' : route.path.startsWith(to)
}

watch(() => route.fullPath, () => (navOpen.value = false))

async function signOut() {
  await auth.logout()
  await navigateTo('/login')
}
</script>

<template>
  <div class="min-h-dvh bg-ink-950 lg:grid lg:grid-cols-[240px_1fr]">
    <!-- Sidebar: fixed drawer on mobile, static column from lg up. -->
    <aside
      class="fixed inset-y-0 left-0 z-50 w-64 transform border-r border-white/10 bg-ink-900 transition-transform lg:static lg:w-auto lg:translate-x-0"
      :class="navOpen ? 'translate-x-0' : '-translate-x-full'"
    >
      <div class="flex h-16 items-center gap-2 px-4">
        <span class="grid h-8 w-8 place-items-center rounded-lg bg-accent-500 font-black text-ink-950">
          S
        </span>
        <span class="text-sm font-extrabold tracking-tight text-white">StreamBox Admin</span>
      </div>

      <nav class="px-2 py-2" aria-label="Admin sections">
        <NuxtLink
          v-for="link in links"
          :key="link.to"
          :to="link.to"
          class="mb-1 flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition"
          :class="isActive(link.to) ? 'bg-white/10 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-white'"
        >
          <span class="grid h-5 w-5 place-items-center">
            <svg viewBox="0 0 24 24" class="h-[18px] w-[18px]" fill="none" stroke="currentColor" stroke-width="1.8">
              <template v-if="link.icon === 'grid'">
                <rect x="4" y="4" width="7" height="7" rx="1.5" />
                <rect x="13" y="4" width="7" height="7" rx="1.5" />
                <rect x="4" y="13" width="7" height="7" rx="1.5" />
                <rect x="13" y="13" width="7" height="7" rx="1.5" />
              </template>
              <template v-else-if="link.icon === 'film'">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="M7 5v14M17 5v14" />
              </template>
              <template v-else-if="link.icon === 'tag'">
                <path d="M4 12l8-8 8 8-8 8z" />
              </template>
              <template v-else-if="link.icon === 'megaphone'">
                <path d="M4 10v4l12 5V5L4 10zM18 9a3 3 0 010 6" stroke-linecap="round" />
              </template>
              <template v-else-if="link.icon === 'users'">
                <circle cx="9" cy="9" r="3.2" />
                <path d="M3.5 19a5.5 5.5 0 0111 0M16 7.2a3 3 0 010 5.6M17 19a5 5 0 00-2-4" stroke-linecap="round" />
              </template>
              <template v-else>
                <path d="M5 7h14M5 12h14M5 17h9" stroke-linecap="round" />
              </template>
            </svg>
          </span>
          {{ link.label }}
        </NuxtLink>
      </nav>

      <div class="absolute inset-x-0 bottom-0 border-t border-white/10 p-3">
        <p class="truncate text-xs font-semibold text-white">{{ auth.user?.email }}</p>
        <p class="text-[11px] uppercase tracking-wide text-accent-400">{{ auth.user?.role }}</p>
        <div class="mt-2 flex flex-wrap gap-2">
          <a :href="config.public.siteUrl" class="text-xs text-slate-400 hover:text-white">
            View site
          </a>
          <button type="button" class="text-xs text-danger-400 hover:text-danger-300" @click="signOut">
            Sign out
          </button>
        </div>
      </div>
    </aside>

    <div
      v-if="navOpen"
      class="fixed inset-0 z-40 bg-black/60 lg:hidden"
      @click="navOpen = false"
    />

    <div class="min-w-0">
      <header class="flex h-16 items-center gap-3 border-b border-white/10 px-4 lg:hidden">
        <button
          type="button"
          class="touch-control rounded-lg p-2 text-slate-300 hover:bg-white/10"
          aria-label="Open navigation"
          @click="navOpen = true"
        >
          <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M4 7h16M4 12h16M4 17h16" stroke-linecap="round" />
          </svg>
        </button>
        <span class="text-sm font-bold text-white">StreamBox Admin</span>
      </header>

      <main class="min-w-0 p-4 sm:p-6">
        <slot />
      </main>
    </div>
  </div>
</template>
