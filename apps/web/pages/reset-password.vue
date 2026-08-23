<script setup lang="ts">
import { SbButton } from '@streambox/ui'
import { passwordSchema } from '@streambox/validation'

const api = useApi()
const route = useRoute()

const token = computed(() => String(route.query.token ?? ''))
const password = ref('')
const done = ref(false)
const busy = ref(false)
const failure = ref<ReturnType<typeof toApiFailure> | null>(null)

const issues = computed(() => {
  if (!password.value) return []
  const result = passwordSchema.safeParse(password.value)
  return result.success ? [] : result.error.issues.map((issue) => issue.message)
})

async function submit() {
  failure.value = null
  if (issues.value.length > 0) return
  busy.value = true
  try {
    await api('/auth/reset-password', {
      method: 'POST',
      body: { token: token.value, password: password.value },
    })
    done.value = true
  } catch (error) {
    failure.value = toApiFailure(error, 'This link is no longer valid.')
  } finally {
    busy.value = false
  }
}

useSeoMeta({ title: 'Choose a new password', robots: 'noindex,nofollow' })
</script>

<template>
  <div class="sb-container flex justify-center py-10">
    <div class="w-full max-w-md">
      <h1 class="text-2xl font-extrabold tracking-tight text-white">Choose a new password</h1>

      <div v-if="!token" class="sb-card mt-6 p-5 text-sm text-slate-300">
        This page needs a reset link.
        <NuxtLink to="/forgot-password" class="text-brand-200 underline decoration-dotted">
          Request a new one
        </NuxtLink>.
      </div>

      <div v-else-if="done" class="sb-card mt-6 p-5">
        <p class="text-sm text-slate-300">
          Your password has been changed and all other sessions were signed out.
        </p>
        <SbButton class="mt-4" block @click="navigateTo('/login')">Sign in</SbButton>
      </div>

      <form v-else class="sb-card mt-6 space-y-4 p-5" @submit.prevent="submit">
        <div>
          <label class="sb-label" for="password">New password</label>
          <input
            id="password"
            v-model="password"
            type="password"
            class="sb-input"
            autocomplete="new-password"
            required
          />
          <ul v-if="issues.length" class="mt-1.5 space-y-0.5">
            <li v-for="issue in issues" :key="issue" class="text-xs text-accent-400">• {{ issue }}</li>
          </ul>
        </div>
        <p v-if="failure" class="rounded-lg bg-danger-500/10 px-3 py-2 text-sm text-danger-400">
          {{ failure.message }}
        </p>
        <SbButton type="submit" block :loading="busy">Change password</SbButton>
      </form>
    </div>
  </div>
</template>
