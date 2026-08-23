import { defineStore } from 'pinia'
import { COOKIE_NAMES } from '@streambox/config'
import type { ConsentState } from '@streambox/types'

/**
 * Consent Manager state.
 *
 * The decision is stored in a first-party cookie so SSR already knows whether
 * advertising scripts may load, and mirrored to the API for a durable record.
 * Nothing advertising-related is loaded before `advertising` is true.
 */
export const useConsentStore = defineStore('consent', () => {
  const config = useRuntimeConfig()
  const required = config.public.consentRequired

  const cookie = useCookie<{ analytics: boolean; advertising: boolean; version: number } | null>(
    COOKIE_NAMES.consent,
    {
      default: () => null,
      sameSite: 'lax',
      maxAge: 180 * 86_400,
      path: '/',
      // Readable by the browser on purpose — the banner needs it pre-hydration.
      httpOnly: false,
    },
  )

  const decided = ref(Boolean(cookie.value))
  const analytics = ref(cookie.value?.analytics ?? !required)
  const advertising = ref(cookie.value?.advertising ?? !required)
  const preferencesOpen = ref(false)

  const showBanner = computed(() => required && !decided.value)
  const canUseAnalytics = computed(() => !required || analytics.value)
  const canUseAdvertising = computed(() => !required || advertising.value)

  /** Compact header form sent with every API request. */
  const header = computed(
    () => `analytics=${analytics.value ? 1 : 0},advertising=${advertising.value ? 1 : 0}`,
  )

  async function persist() {
    cookie.value = { analytics: analytics.value, advertising: advertising.value, version: 1 }
    decided.value = true
    try {
      await useApi()<{ consent: ConsentState }>('/consent', {
        method: 'POST',
        body: { analytics: analytics.value, advertising: advertising.value },
      })
    } catch {
      // The cookie is authoritative for behaviour; the server copy is a record.
    }
  }

  async function acceptAll() {
    analytics.value = true
    advertising.value = true
    preferencesOpen.value = false
    await persist()
  }

  async function rejectNonEssential() {
    analytics.value = false
    advertising.value = false
    preferencesOpen.value = false
    await persist()
  }

  async function savePreferences(next: { analytics: boolean; advertising: boolean }) {
    analytics.value = next.analytics
    advertising.value = next.advertising
    preferencesOpen.value = false
    await persist()
  }

  function openPreferences() {
    preferencesOpen.value = true
  }

  return {
    required,
    decided,
    analytics,
    advertising,
    preferencesOpen,
    showBanner,
    canUseAnalytics,
    canUseAdvertising,
    header,
    acceptAll,
    rejectNonEssential,
    savePreferences,
    openPreferences,
  }
})
