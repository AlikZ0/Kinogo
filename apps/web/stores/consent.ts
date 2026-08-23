import { defineStore } from 'pinia'
import { COOKIE_NAMES } from '@streambox/config'
import type { ConsentState } from '@streambox/types'

/**
 * Consent Manager state.
 *
 * The decision is kept in a first-party cookie and mirrored to the API for a
 * durable record. Nothing advertising-related is requested or loaded before
 * `advertising` is true.
 */
export const useConsentStore = defineStore('consent', () => {
  const config = useRuntimeConfig()
  const required = config.public.consentRequired

  /*
   * The decision lives in a first-party cookie that this store reads and writes
   * through `document.cookie` directly — deliberately *not* through
   * `useCookie`.
   *
   * `useCookie` is backed by `useState`, which hydrates from the SSR payload.
   * Pages are edge-cached (see `routeRules`), so that payload can come from a
   * render made for a visitor who had no cookie; Nuxt would then flush that
   * `null` back and *delete* a real visitor's consent. Reading and writing the
   * cookie ourselves removes that whole class of bug.
   *
   * The server side needs no copy: the consent banner is client-only, and the
   * API reads consent from the request header or cookie on every call.
   */
  const decided = ref(false)
  const analytics = ref(!required)
  const advertising = ref(!required)
  const preferencesOpen = ref(false)

  function readCookie(): { analytics: boolean; advertising: boolean; version: number } | null {
    if (import.meta.server || typeof document === 'undefined') return null
    const entry = document.cookie
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${COOKIE_NAMES.consent}=`))
    if (!entry) return null
    try {
      const parsed = JSON.parse(decodeURIComponent(entry.slice(COOKIE_NAMES.consent.length + 1)))
      return {
        analytics: parsed.analytics === true,
        advertising: parsed.advertising === true,
        version: Number(parsed.version) || 1,
      }
    } catch {
      // A malformed cookie counts as no decision at all.
      return null
    }
  }

  function writeCookie(state: { analytics: boolean; advertising: boolean; version: number }) {
    if (import.meta.server || typeof document === 'undefined') return
    const value = encodeURIComponent(JSON.stringify(state))
    document.cookie = `${COOKIE_NAMES.consent}=${value}; path=/; max-age=${180 * 86_400}; samesite=lax`
  }

  /**
   * Loads the decision from the cookie. Called from a client plugin before the
   * first render, so a returning visitor is never asked twice.
   */
  function hydrateFromDocument() {
    const stored = readCookie()
    if (!stored) return
    analytics.value = stored.analytics
    advertising.value = stored.advertising
    decided.value = true
  }

  const showBanner = computed(() => required && !decided.value)
  const canUseAnalytics = computed(() => !required || analytics.value)
  const canUseAdvertising = computed(() => !required || advertising.value)

  /** Compact header sent with every API request. */
  const header = computed(
    () => `analytics=${analytics.value ? 1 : 0},advertising=${advertising.value ? 1 : 0}`,
  )

  async function persist() {
    const state = { analytics: analytics.value, advertising: advertising.value, version: 1 }
    // Written synchronously so an immediate navigation cannot lose the choice.
    writeCookie(state)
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
    hydrateFromDocument,
    acceptAll,
    rejectNonEssential,
    savePreferences,
    openPreferences,
  }
})
