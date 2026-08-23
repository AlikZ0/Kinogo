<script setup lang="ts">
import { SbButton, SbSpinner } from '@streambox/ui'

const api = useApi()
const route = useRoute()
const auth = useAuthStore()

const state = ref<'pending' | 'ok' | 'failed'>('pending')

onMounted(async () => {
  const token = String(route.query.token ?? '')
  if (!token) {
    state.value = 'failed'
    return
  }
  try {
    await api('/auth/verify-email', { method: 'POST', body: { token } })
    if (auth.isAuthenticated) await auth.fetchMe()
    state.value = 'ok'
  } catch {
    state.value = 'failed'
  }
})

useSeoMeta({ title: 'Confirm your email', robots: 'noindex,nofollow' })
</script>

<template>
  <div class="sb-container flex justify-center py-16">
    <div class="w-full max-w-md text-center">
      <SbSpinner v-if="state === 'pending'" :size="28">Confirming your email…</SbSpinner>

      <template v-else-if="state === 'ok'">
        <h1 class="text-2xl font-extrabold text-white">Email confirmed</h1>
        <p class="mt-2 text-sm text-slate-400">Thanks — your account is fully set up.</p>
        <SbButton class="mt-6" @click="navigateTo('/')">Start watching</SbButton>
      </template>

      <template v-else>
        <h1 class="text-2xl font-extrabold text-white">This link has expired</h1>
        <p class="mt-2 text-sm text-slate-400">
          Confirmation links are valid for 24 hours. Sign in and request a new one from your account
          page.
        </p>
        <SbButton class="mt-6" variant="secondary" @click="navigateTo('/account')">
          Go to account
        </SbButton>
      </template>
    </div>
  </div>
</template>
