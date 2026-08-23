<script setup lang="ts">
import { SbButton } from '@streambox/ui'

const auth = useAuthStore()
const route = useRoute()

const email = ref('')
const password = ref('')
const failure = ref<ReturnType<typeof toApiFailure> | null>(null)

const redirect = computed(() => {
  const target = String(route.query.redirect ?? '/')
  // Only ever redirect within this site.
  return target.startsWith('/') && !target.startsWith('//') ? target : '/'
})

async function submit() {
  failure.value = null
  try {
    await auth.login(email.value, password.value)
    await navigateTo(redirect.value)
  } catch (error) {
    failure.value = toApiFailure(error, 'Could not sign you in.')
  }
}

useSeoMeta({ title: 'Sign in', robots: 'noindex,nofollow' })
</script>

<template>
  <div class="sb-container flex justify-center py-10">
    <div class="w-full max-w-md">
      <h1 class="text-2xl font-extrabold tracking-tight text-white">Welcome back</h1>
      <p class="mt-1 text-sm text-slate-400">Sign in to keep watching where you left off.</p>

      <form class="sb-card mt-6 space-y-4 p-5" novalidate @submit.prevent="submit">
        <div>
          <label class="sb-label" for="email">Email</label>
          <input
            id="email"
            v-model="email"
            type="email"
            class="sb-input"
            autocomplete="email"
            inputmode="email"
            required
            :aria-invalid="Boolean(failure?.fields.email)"
          />
          <p v-if="failure?.fields.email" class="mt-1 text-xs text-danger-400">
            {{ failure.fields.email }}
          </p>
        </div>

        <div>
          <div class="flex items-baseline justify-between">
            <label class="sb-label" for="password">Password</label>
            <NuxtLink to="/forgot-password" class="mb-1.5 text-xs text-brand-200 hover:text-white">
              Forgot password?
            </NuxtLink>
          </div>
          <input
            id="password"
            v-model="password"
            type="password"
            class="sb-input"
            autocomplete="current-password"
            required
          />
        </div>

        <p v-if="failure && !Object.keys(failure.fields).length" class="rounded-lg bg-danger-500/10 px-3 py-2 text-sm text-danger-400">
          {{ failure.message }}
        </p>

        <SbButton type="submit" block :loading="auth.pending">Sign in</SbButton>
      </form>

      <p class="mt-4 text-center text-sm text-slate-400">
        No account yet?
        <NuxtLink :to="`/register${route.query.redirect ? `?redirect=${route.query.redirect}` : ''}`" class="font-semibold text-brand-200 hover:text-white">
          Create one
        </NuxtLink>
      </p>
    </div>
  </div>
</template>
