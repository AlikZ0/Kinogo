<script setup lang="ts">
import { SbButton } from '@streambox/ui'

const auth = useAuthStore()
const route = useRoute()
const searchOpen = ref(false)
const menuOpen = ref(false)
const scrolled = ref(false)

const links = [
  { to: '/', label: 'Home' },
  { to: '/movies', label: 'Catalogue' },
  { to: '/movies?sort=newest', label: 'New' },
  { to: '/premium', label: 'Premium' },
]

function isActive(to: string) {
  const path = to.split('?')[0]!
  return path === '/' ? route.path === '/' : route.path.startsWith(path)
}

// The header is transparent over the hero and gains a backdrop once scrolled.
onMounted(() => {
  const onScroll = () => {
    scrolled.value = window.scrollY > 24
  }
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })
  onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))
})

watch(() => route.fullPath, () => {
  menuOpen.value = false
  searchOpen.value = false
})

async function signOut() {
  await auth.logout()
  menuOpen.value = false
  await navigateTo('/')
}
</script>

<template>
  <header
    class="fixed inset-x-0 top-0 z-50 transition-colors duration-300"
    :class="scrolled ? 'bg-ink-950/95 shadow-lg backdrop-blur-md' : 'bg-gradient-to-b from-ink-950/95 to-transparent'"
    style="padding-top: env(safe-area-inset-top)"
  >
    <div class="sb-container flex h-16 items-center gap-3 md:h-20 md:gap-6">
      <NuxtLink to="/" class="flex shrink-0 items-center gap-2" aria-label="StreamBox home">
        <span class="grid h-8 w-8 place-items-center rounded-lg bg-brand-500 font-black text-white">S</span>
        <span class="hidden text-lg font-extrabold tracking-tight text-white sm:block">StreamBox</span>
      </NuxtLink>

      <nav class="hidden items-center gap-1 md:flex" aria-label="Main">
        <NuxtLink
          v-for="link in links"
          :key="link.to"
          :to="link.to"
          class="rounded-lg px-3 py-2 text-sm font-medium transition"
          :class="isActive(link.to) ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'"
        >
          {{ link.label }}
        </NuxtLink>
      </nav>

      <div class="ml-auto flex items-center gap-2">
        <button
          type="button"
          class="touch-control rounded-lg p-2.5 text-slate-200 hover:bg-white/10"
          aria-label="Search"
          @click="searchOpen = true"
        >
          <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.6-3.6" stroke-linecap="round" />
          </svg>
        </button>

        <template v-if="auth.isAuthenticated">
          <SbButton
            v-if="!auth.isPremium"
            variant="accent"
            size="sm"
            class="hidden sm:inline-flex"
            @click="navigateTo('/premium')"
          >
            Go Premium
          </SbButton>

          <div class="relative">
            <button
              type="button"
              class="touch-control flex items-center gap-2 rounded-lg p-1.5 hover:bg-white/10"
              :aria-expanded="menuOpen"
              aria-haspopup="menu"
              @click="menuOpen = !menuOpen"
            >
              <span
                class="grid h-8 w-8 place-items-center rounded-full bg-ink-700 text-sm font-semibold uppercase text-slate-200"
              >
                {{ auth.displayName.slice(0, 1) }}
              </span>
              <svg viewBox="0 0 24 24" class="hidden h-4 w-4 text-slate-400 sm:block" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M6 9l6 6 6-6" stroke-linecap="round" />
              </svg>
            </button>

            <Transition name="menu">
              <div
                v-if="menuOpen"
                class="sb-card absolute right-0 top-12 w-56 overflow-hidden p-1.5"
                role="menu"
              >
                <div class="px-3 py-2">
                  <p class="truncate text-sm font-semibold text-white">{{ auth.displayName }}</p>
                  <p class="truncate text-xs text-slate-400">{{ auth.user?.email }}</p>
                  <p class="mt-1 text-xs font-semibold" :class="auth.isPremium ? 'text-accent-400' : 'text-slate-500'">
                    {{ auth.isPremium ? 'Premium' : 'Free plan' }}
                  </p>
                </div>
                <div class="my-1 h-px bg-white/10" />
                <NuxtLink v-for="item in [
                  { to: '/favorites', label: 'Favourites' },
                  { to: '/history', label: 'Watch history' },
                  { to: '/account', label: 'Account' },
                  { to: '/premium', label: 'Subscription' },
                ]" :key="item.to" :to="item.to" class="block rounded-md px-3 py-2 text-sm text-slate-200 hover:bg-white/10" role="menuitem">
                  {{ item.label }}
                </NuxtLink>
                <a
                  v-if="auth.isStaff"
                  href="/admin"
                  class="block rounded-md px-3 py-2 text-sm text-brand-200 hover:bg-white/10"
                  role="menuitem"
                >
                  Admin panel
                </a>
                <div class="my-1 h-px bg-white/10" />
                <button
                  type="button"
                  class="w-full rounded-md px-3 py-2 text-left text-sm text-danger-400 hover:bg-white/10"
                  role="menuitem"
                  @click="signOut"
                >
                  Sign out
                </button>
              </div>
            </Transition>
          </div>
        </template>

        <template v-else>
          <NuxtLink to="/login" class="rounded-lg px-3 py-2 text-sm font-medium text-slate-200 hover:bg-white/10">
            Sign in
          </NuxtLink>
          <SbButton size="sm" class="hidden sm:inline-flex" @click="navigateTo('/register')">
            Create account
          </SbButton>
        </template>
      </div>
    </div>

    <SearchOverlay v-model:open="searchOpen" />
  </header>
</template>

<style scoped>
.menu-enter-active,
.menu-leave-active {
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}
.menu-enter-from,
.menu-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
</style>
