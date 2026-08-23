<script setup lang="ts">
import { SbButton, formatDate } from '@streambox/ui'
import { passwordSchema } from '@streambox/validation'

definePageMeta({ middleware: 'auth' })

const api = useApi()
const auth = useAuthStore()
const consent = useConsentStore()

const displayName = ref(auth.user?.displayName ?? '')
const savingProfile = ref(false)
const profileSaved = ref(false)

const currentPassword = ref('')
const newPassword = ref('')
const passwordBusy = ref(false)
const passwordDone = ref(false)
const passwordFailure = ref<ReturnType<typeof toApiFailure> | null>(null)

const verificationSent = ref(false)

await auth.fetchSubscription().catch(() => null)

const passwordIssues = computed(() => {
  if (!newPassword.value) return []
  const result = passwordSchema.safeParse(newPassword.value)
  return result.success ? [] : result.error.issues.map((issue) => issue.message)
})

async function saveProfile() {
  savingProfile.value = true
  profileSaved.value = false
  try {
    await api('/auth/me', { method: 'PATCH', body: { displayName: displayName.value || null } })
    await auth.fetchMe()
    profileSaved.value = true
  } finally {
    savingProfile.value = false
  }
}

async function changePassword() {
  passwordFailure.value = null
  if (passwordIssues.value.length > 0) return
  passwordBusy.value = true
  try {
    await api('/auth/change-password', {
      method: 'POST',
      body: { currentPassword: currentPassword.value, newPassword: newPassword.value },
    })
    passwordDone.value = true
    currentPassword.value = ''
    newPassword.value = ''
    // Every session was revoked server-side, including this one.
    auth.clear()
    await navigateTo('/login')
  } catch (error) {
    passwordFailure.value = toApiFailure(error, 'Could not change your password.')
  } finally {
    passwordBusy.value = false
  }
}

async function resendVerification() {
  await api('/auth/resend-verification', { method: 'POST' }).catch(() => null)
  verificationSent.value = true
}

async function signOutEverywhere() {
  await api('/auth/logout-all', { method: 'POST' }).catch(() => null)
  auth.clear()
  await navigateTo('/login')
}

useSeoMeta({ title: 'Account', robots: 'noindex,nofollow' })
</script>

<template>
  <div class="sb-container max-w-3xl py-6">
    <h1 class="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Account</h1>

    <!-- Plan -->
    <section class="sb-card mt-6 p-5">
      <h2 class="text-sm font-semibold uppercase tracking-wide text-slate-400">Plan</h2>
      <div class="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-lg font-bold" :class="auth.isPremium ? 'text-accent-400' : 'text-white'">
            {{ auth.isPremium ? 'Premium' : 'Free' }}
          </p>
          <p class="mt-1 text-sm text-slate-400">
            <template v-if="auth.subscription?.expiresAt">
              {{ auth.subscription.cancelAtPeriodEnd ? 'Access ends' : 'Renews' }}
              {{ formatDate(auth.subscription.expiresAt) }}
            </template>
            <template v-else>Ad-supported, up to 720p.</template>
          </p>
        </div>
        <SbButton :variant="auth.isPremium ? 'secondary' : 'accent'" @click="navigateTo('/premium')">
          {{ auth.isPremium ? 'Manage subscription' : 'Upgrade to Premium' }}
        </SbButton>
      </div>
    </section>

    <!-- Profile -->
    <section class="sb-card mt-5 p-5">
      <h2 class="text-sm font-semibold uppercase tracking-wide text-slate-400">Profile</h2>
      <form class="mt-3 space-y-4" @submit.prevent="saveProfile">
        <div>
          <label class="sb-label" for="email">Email</label>
          <input id="email" :value="auth.user?.email" class="sb-input" type="email" disabled />
          <p v-if="auth.user && !auth.user.emailVerified" class="mt-2 text-xs text-accent-400">
            Your email is not confirmed yet.
            <button v-if="!verificationSent" type="button" class="underline" @click="resendVerification">
              Resend the confirmation link
            </button>
            <span v-else>Confirmation link sent.</span>
          </p>
        </div>
        <div>
          <label class="sb-label" for="displayName">Display name</label>
          <input id="displayName" v-model="displayName" class="sb-input" type="text" maxlength="60" />
        </div>
        <div class="flex items-center gap-3">
          <SbButton type="submit" :loading="savingProfile">Save changes</SbButton>
          <span v-if="profileSaved" class="text-sm text-success-400">Saved</span>
        </div>
      </form>
    </section>

    <!-- Security -->
    <section class="sb-card mt-5 p-5">
      <h2 class="text-sm font-semibold uppercase tracking-wide text-slate-400">Security</h2>
      <form class="mt-3 space-y-4" @submit.prevent="changePassword">
        <div>
          <label class="sb-label" for="current">Current password</label>
          <input id="current" v-model="currentPassword" class="sb-input" type="password" autocomplete="current-password" />
        </div>
        <div>
          <label class="sb-label" for="new">New password</label>
          <input id="new" v-model="newPassword" class="sb-input" type="password" autocomplete="new-password" />
          <ul v-if="passwordIssues.length" class="mt-1.5 space-y-0.5">
            <li v-for="issue in passwordIssues" :key="issue" class="text-xs text-accent-400">• {{ issue }}</li>
          </ul>
        </div>
        <p v-if="passwordFailure" class="rounded-lg bg-danger-500/10 px-3 py-2 text-sm text-danger-400">
          {{ passwordFailure.message }}
        </p>
        <p class="text-xs text-slate-500">
          Changing your password signs you out of every device.
        </p>
        <SbButton type="submit" :loading="passwordBusy">Change password</SbButton>
      </form>

      <div class="mt-5 border-t border-white/10 pt-4">
        <SbButton variant="ghost" @click="signOutEverywhere">Sign out of all devices</SbButton>
      </div>
    </section>

    <!-- Privacy -->
    <section class="sb-card mt-5 p-5">
      <h2 class="text-sm font-semibold uppercase tracking-wide text-slate-400">Privacy</h2>
      <dl class="mt-3 space-y-1 text-sm">
        <div class="flex justify-between gap-4">
          <dt class="text-slate-400">Analytics</dt>
          <dd class="font-medium" :class="consent.analytics ? 'text-success-400' : 'text-slate-500'">
            {{ consent.analytics ? 'Allowed' : 'Off' }}
          </dd>
        </div>
        <div class="flex justify-between gap-4">
          <dt class="text-slate-400">Advertising</dt>
          <dd class="font-medium" :class="consent.advertising ? 'text-success-400' : 'text-slate-500'">
            {{ consent.advertising ? 'Allowed' : 'Off' }}
          </dd>
        </div>
      </dl>
      <SbButton class="mt-4" variant="secondary" @click="consent.openPreferences()">
        Manage cookie preferences
      </SbButton>
      <p class="mt-3 text-xs leading-relaxed text-slate-500">
        See the <NuxtLink to="/privacy" class="underline">privacy policy</NuxtLink> for what we store
        and how long we keep it.
      </p>
    </section>
  </div>
</template>
