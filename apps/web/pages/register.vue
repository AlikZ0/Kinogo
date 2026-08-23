<script setup lang="ts">
import { SbButton } from '@streambox/ui'
import { passwordSchema } from '@streambox/validation'

const auth = useAuthStore()
const route = useRoute()

const email = ref('')
const password = ref('')
const displayName = ref('')
const acceptTerms = ref(false)
const failure = ref<ReturnType<typeof toApiFailure> | null>(null)

/** Live client-side mirror of the API's password policy. */
const passwordIssues = computed(() => {
  if (!password.value) return []
  const result = passwordSchema.safeParse(password.value)
  return result.success ? [] : result.error.issues.map((issue) => issue.message)
})

const redirect = computed(() => {
  const target = String(route.query.redirect ?? '/')
  return target.startsWith('/') && !target.startsWith('//') ? target : '/'
})

async function submit() {
  failure.value = null
  if (!acceptTerms.value || passwordIssues.value.length > 0) return
  try {
    await auth.register({
      email: email.value,
      password: password.value,
      displayName: displayName.value || undefined,
    })
    await navigateTo(redirect.value)
  } catch (error) {
    failure.value = toApiFailure(error, 'Could not create your account.')
  }
}

useSeoMeta({ title: 'Create account', robots: 'noindex,nofollow' })
</script>

<template>
  <div class="sb-container flex justify-center py-10">
    <div class="w-full max-w-md">
      <h1 class="text-2xl font-extrabold tracking-tight text-white">Create your account</h1>
      <p class="mt-1 text-sm text-slate-400">
        Free forever, ad-supported. Upgrade to Premium any time.
      </p>

      <form class="sb-card mt-6 space-y-4 p-5" novalidate @submit.prevent="submit">
        <div>
          <label class="sb-label" for="name">Display name <span class="text-slate-600">(optional)</span></label>
          <input id="name" v-model="displayName" type="text" class="sb-input" autocomplete="nickname" maxlength="60" />
        </div>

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
          />
          <p v-if="failure?.fields.email" class="mt-1 text-xs text-danger-400">{{ failure.fields.email }}</p>
        </div>

        <div>
          <label class="sb-label" for="password">Password</label>
          <input
            id="password"
            v-model="password"
            type="password"
            class="sb-input"
            autocomplete="new-password"
            required
          />
          <ul v-if="passwordIssues.length" class="mt-1.5 space-y-0.5">
            <li v-for="issue in passwordIssues" :key="issue" class="text-xs text-accent-400">
              • {{ issue }}
            </li>
          </ul>
        </div>

        <label class="flex items-start gap-2.5 text-sm text-slate-300">
          <input v-model="acceptTerms" type="checkbox" class="mt-0.5 accent-brand-400" required />
          <span>
            I agree to the
            <NuxtLink to="/terms" class="text-brand-200 underline decoration-dotted">terms of service</NuxtLink>
            and the
            <NuxtLink to="/privacy" class="text-brand-200 underline decoration-dotted">privacy policy</NuxtLink>.
          </span>
        </label>

        <p v-if="failure && !Object.keys(failure.fields).length" class="rounded-lg bg-danger-500/10 px-3 py-2 text-sm text-danger-400">
          {{ failure.message }}
        </p>

        <SbButton type="submit" block :loading="auth.pending" :disabled="!acceptTerms">
          Create account
        </SbButton>
      </form>

      <p class="mt-4 text-center text-sm text-slate-400">
        Already registered?
        <NuxtLink to="/login" class="font-semibold text-brand-200 hover:text-white">Sign in</NuxtLink>
      </p>
    </div>
  </div>
</template>
