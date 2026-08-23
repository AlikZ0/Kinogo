<script setup lang="ts">
const route = useRoute()
const auth = useAuthStore()

const items = computed(() => [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/movies', label: 'Browse', icon: 'grid' },
  { to: '/search', label: 'Search', icon: 'search' },
  { to: auth.isAuthenticated ? '/favorites' : '/login', label: auth.isAuthenticated ? 'Saved' : 'Sign in', icon: 'heart' },
  { to: auth.isAuthenticated ? '/history' : '/premium', label: auth.isAuthenticated ? 'History' : 'Premium', icon: 'clock' },
])

function isActive(to: string) {
  return to === '/' ? route.path === '/' : route.path.startsWith(to)
}
</script>

<template>
  <!-- Thumb-reachable primary navigation; hidden from tablet up. -->
  <nav
    class="sb-safe-bottom fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-ink-950/95 backdrop-blur-md md:hidden"
    aria-label="Primary"
  >
    <ul class="grid grid-cols-5">
      <li v-for="item in items" :key="item.to">
        <NuxtLink
          :to="item.to"
          class="touch-control no-tap-highlight flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium"
          :class="isActive(item.to) ? 'text-white' : 'text-slate-400'"
          :aria-current="isActive(item.to) ? 'page' : undefined"
        >
          <svg viewBox="0 0 24 24" class="h-[22px] w-[22px]" fill="none" stroke="currentColor" stroke-width="1.8">
            <template v-if="item.icon === 'home'">
              <path d="M4 11l8-6 8 6v8a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1v-8z" stroke-linecap="round" />
            </template>
            <template v-else-if="item.icon === 'grid'">
              <rect x="4" y="4" width="7" height="7" rx="1.5" />
              <rect x="13" y="4" width="7" height="7" rx="1.5" />
              <rect x="4" y="13" width="7" height="7" rx="1.5" />
              <rect x="13" y="13" width="7" height="7" rx="1.5" />
            </template>
            <template v-else-if="item.icon === 'search'">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.6-3.6" stroke-linecap="round" />
            </template>
            <template v-else-if="item.icon === 'heart'">
              <path d="M12 20s-7-4.5-7-9a4 4 0 017-2.5A4 4 0 0119 11c0 4.5-7 9-7 9z" stroke-linecap="round" />
            </template>
            <template v-else>
              <circle cx="12" cy="12" r="8" />
              <path d="M12 8v4l3 2" stroke-linecap="round" />
            </template>
          </svg>
          {{ item.label }}
        </NuxtLink>
      </li>
    </ul>
  </nav>
</template>
