<script setup lang="ts">
import { SbButton } from '@streambox/ui'

const api = useApi()
const email = ref('')
const sent = ref(false)
const busy = ref(false)

async function submit() {
  busy.value = true
  try {
    await api('/auth/forgot-password', { method: 'POST', body: { email: email.value } })
  } catch {
    // The endpoint intentionally answers the same way for unknown addresses,
    // so the UI does too.
  } finally {
    busy.value = false
    sent.value = true
  }
}

useSeoMeta({ title: 'Reset your password', robots: 'noindex,nofollow' })
</script>

<template>
  <div class="sb-container flex justify-center py-10">
    <div class="w-full max-w-md">
      <h1 class="text-2xl font-extrabold tracking-tight text-white">Reset your password</h1>

      <div v-if="sent" class="sb-card mt-6 p-5">
        <p class="text-sm leading-relaxed text-slate-300">
          If an account exists for <strong class="text-white">{{ email }}</strong>, a reset link is on
          its way. The link is valid for one hour.
        </p>
        <p class="mt-3 text-xs text-slate-500">
          In development the link is printed in the API log instead of being emailed.
        </p>
        <SbButton class="mt-4" variant="secondary" block @click="navigateTo('/login')">
          Back to sign in
        </SbButton>
      </div>

      <form v-else class="sb-card mt-6 space-y-4 p-5" @submit.prevent="submit">
        <p class="text-sm text-slate-400">
          Enter the email you signed up with and we will send you a reset link.
        </p>
        <div>
          <label class="sb-label" for="email">Email</label>
          <input id="email" v-model="email" type="email" class="sb-input" autocomplete="email" required />
        </div>
        <SbButton type="submit" block :loading="busy">Send reset link</SbButton>
      </form>
    </div>
  </div>
</template>
