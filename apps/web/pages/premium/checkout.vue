<script setup lang="ts">
import { SbButton, SbSpinner, formatMoney } from '@streambox/ui'
import type { SubscriptionDto } from '@streambox/types'

/**
 * Development checkout screen.
 *
 * `MockPaymentProvider` sends the browser here instead of to a payment page, so
 * the whole subscribe → activate → entitlement flow can be exercised without a
 * payment network. A real PaymentProvider redirects to its own hosted page and
 * comes back to /premium/success.
 */
definePageMeta({ middleware: 'auth' })

const api = useApi()
const route = useRoute()
const auth = useAuthStore()

const sessionId = computed(() => String(route.query.session ?? ''))
const amount = computed(() => Number(route.query.amount ?? 0))
const interval = computed(() => String(route.query.interval ?? 'month'))

const state = ref<'idle' | 'working' | 'done' | 'failed'>('idle')
const message = ref('')

async function confirm() {
  state.value = 'working'
  try {
    await api<{ subscription: SubscriptionDto }>('/subscription/activate', {
      method: 'POST',
      body: { sessionId: sessionId.value },
    })
    // The access token carries the plan, so it must be reissued.
    await auth.bootstrap()
    await auth.fetchMe()
    state.value = 'done'
    await navigateTo('/premium/success')
  } catch (error) {
    message.value = toApiFailure(error, 'Activation failed.').message
    state.value = 'failed'
  }
}

useSeoMeta({ title: 'Checkout', robots: 'noindex,nofollow' })
</script>

<template>
  <div class="sb-container flex justify-center py-12">
    <div class="w-full max-w-md">
      <div class="sb-card p-6">
        <p class="text-xs font-semibold uppercase tracking-wider text-accent-400">
          Development checkout
        </p>
        <h1 class="mt-2 text-2xl font-extrabold text-white">Confirm your subscription</h1>

        <dl class="mt-5 space-y-2 text-sm">
          <div class="flex justify-between">
            <dt class="text-slate-400">Plan</dt>
            <dd class="font-semibold text-white">Premium</dd>
          </div>
          <div class="flex justify-between">
            <dt class="text-slate-400">Billing</dt>
            <dd class="font-semibold text-white">{{ interval === 'year' ? 'Yearly' : 'Monthly' }}</dd>
          </div>
          <div class="flex justify-between">
            <dt class="text-slate-400">Amount</dt>
            <dd class="font-semibold text-white">{{ formatMoney(amount) }}</dd>
          </div>
        </dl>

        <p class="mt-5 rounded-lg bg-ink-800/80 p-3 text-xs leading-relaxed text-slate-400">
          No payment is taken. This screen is served by the mock payment provider so the
          subscription lifecycle can be tested end to end. Configure
          <code class="text-slate-300">PAYMENT_PROVIDER</code> to use a real gateway.
        </p>

        <div v-if="!sessionId" class="mt-5 text-sm text-danger-400">
          This checkout link is missing its session id.
        </div>

        <template v-else>
          <SbButton class="mt-5" block :loading="state === 'working'" @click="confirm">
            Activate Premium
          </SbButton>
          <SbButton class="mt-2" variant="ghost" block @click="navigateTo('/premium')">
            Cancel
          </SbButton>
        </template>

        <p v-if="state === 'failed'" class="mt-3 text-sm text-danger-400">{{ message }}</p>
        <SbSpinner v-if="state === 'done'" class="mt-3">Redirecting…</SbSpinner>
      </div>
    </div>
  </div>
</template>
