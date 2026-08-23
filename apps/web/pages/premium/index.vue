<script setup lang="ts">
import { SbBadge, SbButton, formatDate, formatMoney } from '@streambox/ui'
import type { CheckoutSession, PlanDto, SubscriptionDto } from '@streambox/types'

const api = useApi()
const auth = useAuthStore()
const route = useRoute()

const interval = ref<'month' | 'year'>('month')
const busy = ref(false)
const failure = ref<ReturnType<typeof toApiFailure> | null>(null)

const { data: plansData } = await useAsyncData('plans', () =>
  api<{ items: PlanDto[] }>('/subscription/plans'),
)

const subscription = ref<SubscriptionDto | null>(null)
onMounted(async () => {
  if (auth.isAuthenticated) subscription.value = await auth.fetchSubscription()
})

const plans = computed(() => plansData.value?.items ?? [])
const premium = computed(() => plans.value.find((plan) => plan.plan === 'PREMIUM'))

/** Yearly billing is priced at ~2 months free; the API is the source of truth. */
const price = computed(() => {
  const cents = premium.value?.priceCents ?? 0
  return interval.value === 'year' ? Math.round(cents * 12 * 0.83) : cents
})
const perMonth = computed(() =>
  interval.value === 'year' ? Math.round(price.value / 12) : price.value,
)

async function startCheckout() {
  if (!auth.isAuthenticated) {
    await navigateTo(`/login?redirect=${encodeURIComponent(route.fullPath)}`)
    return
  }
  busy.value = true
  failure.value = null
  try {
    const response = await api<{ session: CheckoutSession }>('/subscription/checkout', {
      method: 'POST',
      body: { plan: 'PREMIUM', interval: interval.value },
    })
    /*
     * A hosted gateway sends us off-site; the mock provider returns a URL on
     * our own origin, which must be navigated as an internal route (Nuxt
     * blocks absolute same-origin URLs unless they are marked external).
     */
    const target = new URL(response.session.checkoutUrl, window.location.origin)
    if (target.origin === window.location.origin) {
      await navigateTo(`${target.pathname}${target.search}`)
    } else {
      await navigateTo(target.toString(), { external: true })
    }
  } catch (error) {
    failure.value = toApiFailure(error, 'Could not start checkout.')
  } finally {
    busy.value = false
  }
}

async function cancel() {
  if (!confirm('Cancel Premium at the end of the current period?')) return
  busy.value = true
  try {
    const response = await api<{ subscription: SubscriptionDto }>('/subscription/cancel', {
      method: 'POST',
    })
    subscription.value = response.subscription
    await auth.fetchMe()
  } finally {
    busy.value = false
  }
}

useSeoMeta({
  title: 'Premium',
  description:
    'StreamBox Premium removes every ad, unlocks Full HD playback and can be cancelled at any time.',
})
</script>

<template>
  <div class="sb-container max-w-5xl py-8">
    <div class="text-center">
      <SbBadge tone="accent">Premium</SbBadge>
      <h1 class="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
        Watch without interruptions
      </h1>
      <p class="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-400 sm:text-base">
        Premium removes every ad, unlocks the highest rendition and keeps working across all your
        devices. Cancel whenever you like — access runs to the end of the paid period.
      </p>
    </div>

    <!-- Billing interval -->
    <div class="mt-8 flex justify-center">
      <div class="inline-flex rounded-xl bg-ink-800 p-1 ring-1 ring-white/10">
        <button
          v-for="option in (['month', 'year'] as const)"
          :key="option"
          type="button"
          class="touch-control rounded-lg px-4 py-2 text-sm font-semibold transition"
          :class="interval === option ? 'bg-brand-500 text-white' : 'text-slate-300 hover:text-white'"
          @click="interval = option"
        >
          {{ option === 'month' ? 'Monthly' : 'Yearly' }}
          <span v-if="option === 'year'" class="ml-1 text-[11px] text-accent-400">−17%</span>
        </button>
      </div>
    </div>

    <div class="mt-8 grid gap-4 md:grid-cols-2">
      <div
        v-for="plan in plans"
        :key="plan.plan"
        class="sb-card flex flex-col p-6"
        :class="plan.plan === 'PREMIUM' ? 'ring-2 ring-accent-500/60' : ''"
      >
        <div class="flex items-baseline justify-between gap-3">
          <h2 class="text-xl font-bold text-white">{{ plan.name }}</h2>
          <SbBadge v-if="plan.plan === 'PREMIUM'" tone="accent">Best value</SbBadge>
        </div>

        <p class="mt-4">
          <span class="text-3xl font-extrabold text-white">
            {{ plan.plan === 'PREMIUM' ? formatMoney(perMonth, plan.currency) : formatMoney(0, plan.currency) }}
          </span>
          <span class="text-sm text-slate-400">
            {{ plan.plan === 'PREMIUM' ? '/ month' : 'forever' }}
          </span>
        </p>
        <p v-if="plan.plan === 'PREMIUM' && interval === 'year'" class="mt-1 text-xs text-slate-500">
          Billed {{ formatMoney(price, plan.currency) }} once a year
        </p>

        <ul class="mt-5 flex-1 space-y-2.5">
          <li v-for="feature in plan.features" :key="feature" class="flex items-start gap-2 text-sm text-slate-300">
            <svg viewBox="0 0 24 24" class="mt-0.5 h-4 w-4 shrink-0 text-success-400" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M5 13l4 4L19 7" stroke-linecap="round" />
            </svg>
            {{ feature }}
          </li>
        </ul>

        <div class="mt-6">
          <template v-if="plan.plan === 'PREMIUM'">
            <template v-if="auth.isPremium">
              <p class="mb-3 text-sm text-success-400">
                You are on Premium.
                <span v-if="subscription?.expiresAt">
                  {{ subscription.cancelAtPeriodEnd ? 'Access ends' : 'Renews' }}
                  {{ formatDate(subscription.expiresAt) }}.
                </span>
              </p>
              <SbButton
                v-if="!subscription?.cancelAtPeriodEnd"
                variant="secondary"
                block
                :loading="busy"
                @click="cancel"
              >
                Cancel subscription
              </SbButton>
              <p v-else class="text-xs text-slate-500">
                Cancellation scheduled — you keep access until the date above.
              </p>
            </template>
            <SbButton v-else variant="accent" block :loading="busy" @click="startCheckout">
              Get Premium
            </SbButton>
          </template>
          <SbButton v-else variant="ghost" block disabled>
            {{ auth.isPremium ? 'Included below' : 'Your current plan' }}
          </SbButton>
        </div>
      </div>
    </div>

    <p v-if="failure" class="mt-4 rounded-lg bg-danger-500/10 px-3 py-2 text-center text-sm text-danger-400">
      {{ failure.message }}
    </p>

    <section class="mt-12">
      <h2 class="text-lg font-bold text-white">How advertising works on the free plan</h2>
      <p class="mt-2 max-w-3xl text-sm leading-relaxed text-slate-400">
        The free plan is funded by advertising: one pre-roll per session, a limited number of
        mid-rolls in long titles, and banner slots between content blocks. Frequency caps are
        enforced server-side, and nothing is requested from an advertising partner until you allow
        it. Read the details on the
        <NuxtLink to="/advertising" class="text-brand-200 underline decoration-dotted">
          advertising page
        </NuxtLink>.
      </p>
    </section>
  </div>
</template>
