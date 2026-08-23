<script setup lang="ts">
import { SbButton } from '@streambox/ui'

definePageMeta({ middleware: 'auth' })

const auth = useAuthStore()
const route = useRoute()
const api = useApi()

/**
 * Also handles the return trip from a hosted payment page, which appends
 * `?session=…` — activating here makes the flow work without relying on the
 * webhook having landed first.
 */
onMounted(async () => {
  const sessionId = String(route.query.session ?? '')
  if (sessionId) {
    await api('/subscription/activate', { method: 'POST', body: { sessionId } }).catch(() => null)
  }
  await auth.bootstrap()
  await auth.fetchMe().catch(() => null)
  await auth.fetchSubscription().catch(() => null)
})

useSeoMeta({ title: 'Welcome to Premium', robots: 'noindex,nofollow' })
</script>

<template>
  <div class="sb-container flex justify-center py-16">
    <div class="max-w-md text-center">
      <div class="mx-auto grid h-16 w-16 place-items-center rounded-full bg-success-500/15">
        <svg viewBox="0 0 24 24" class="h-8 w-8 text-success-400" fill="none" stroke="currentColor" stroke-width="2.5">
          <path d="M5 13l4 4L19 7" stroke-linecap="round" />
        </svg>
      </div>
      <h1 class="mt-5 text-2xl font-extrabold text-white">You are on Premium</h1>
      <p class="mt-2 text-sm leading-relaxed text-slate-400">
        Advertising is switched off across the site and Full HD is unlocked. Enjoy.
      </p>
      <div class="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <SbButton @click="navigateTo('/')">Start watching</SbButton>
        <SbButton variant="ghost" @click="navigateTo('/account')">View account</SbButton>
      </div>
      <p v-if="!auth.isPremium" class="mt-4 text-xs text-slate-500">
        If your plan still shows as Free, refresh in a moment — activation can take a few seconds.
      </p>
    </div>
  </div>
</template>
