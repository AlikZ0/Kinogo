<script setup lang="ts">
import { SbButton } from '@streambox/ui'

definePageMeta({ layout: 'auth' })

const auth = useAuthStore()
const route = useRoute()

const email = ref('')
const password = ref('')
const failure = ref<ReturnType<typeof toApiFailure> | null>(null)
const denied = computed(() => route.query.denied === '1')

async function submit() {
  failure.value = null
  try {
    await auth.login(email.value, password.value)
    if (!auth.isStaff) {
      failure.value = {
        code: 'INSUFFICIENT_ROLE',
        message: 'This account does not have access to the admin panel.',
        fields: {},
      }
      auth.clear()
      return
    }
    const redirect = String(route.query.redirect ?? '/')
    await navigateTo(redirect.startsWith('/') ? redirect : '/')
  } catch (error) {
    failure.value = toApiFailure(error, 'Could not sign you in.')
  }
}
</script>

<template>
  <div class="w-full max-w-sm">
    <div class="mb-6 flex items-center gap-2">
      <span class="grid h-9 w-9 place-items-center rounded-lg bg-accent-500 font-black text-ink-950">S</span>
      <span class="text-lg font-extrabold text-white">StreamBox Admin</span>
    </div>

    <form class="sb-card space-y-4 p-5" @submit.prevent="submit">
      <p v-if="denied" class="rounded-lg bg-accent-500/10 px-3 py-2 text-sm text-accent-400">
        Your account does not have admin access.
      </p>

      <div>
        <label class="sb-label" for="email">Email</label>
        <input id="email" v-model="email" class="sb-input" type="email" autocomplete="email" required />
      </div>
      <div>
        <label class="sb-label" for="password">Password</label>
        <input
          id="password"
          v-model="password"
          class="sb-input"
          type="password"
          autocomplete="current-password"
          required
        />
      </div>

      <p v-if="failure" class="rounded-lg bg-danger-500/10 px-3 py-2 text-sm text-danger-400">
        {{ failure.message }}
      </p>

      <SbButton type="submit" block :loading="auth.pending">Sign in</SbButton>
    </form>

    <p class="mt-4 text-center text-xs text-slate-500">
      Staff access only. Actions are recorded in the audit log.
    </p>
  </div>
</template>
