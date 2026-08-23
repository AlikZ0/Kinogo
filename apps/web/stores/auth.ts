import { defineStore } from 'pinia'
import { COOKIE_NAMES } from '@streambox/config'
import type { AuthResponse, SubscriptionDto, UserDto } from '@streambox/types'

/**
 * Authentication state.
 *
 * The access token is held in memory only — never in localStorage — so an XSS
 * bug cannot exfiltrate a long-lived credential. The refresh token lives in an
 * httpOnly cookie and is rotated by the API on every use.
 */
export const useAuthStore = defineStore('auth', () => {
  const user = ref<UserDto | null>(null)
  const accessToken = ref<string | null>(null)
  const subscription = ref<SubscriptionDto | null>(null)
  /** True once a bootstrap attempt has finished (successful or not). */
  const initialised = ref(false)
  const pending = ref(false)

  const isAuthenticated = computed(() => Boolean(user.value))
  const isPremium = computed(() => user.value?.isPremium === true)
  const isStaff = computed(
    () => user.value?.role === 'MODERATOR' || user.value?.role === 'ADMIN' || user.value?.role === 'SUPER_ADMIN',
  )
  const displayName = computed(
    () => user.value?.displayName || user.value?.email.split('@')[0] || 'Guest',
  )

  function applySession(response: AuthResponse) {
    user.value = response.user
    accessToken.value = response.tokens.accessToken
  }

  function clear() {
    user.value = null
    accessToken.value = null
    subscription.value = null
  }

  /**
   * Exchanges the refresh cookie for an access token on first client load.
   *
   * The refresh cookie is httpOnly, so we probe its readable CSRF partner
   * (issued and cleared together) to avoid a guaranteed-401 round trip for
   * every anonymous visitor.
   */
  async function bootstrap() {
    if (initialised.value || import.meta.server) return
    initialised.value = true
    if (!useCookie(COOKIE_NAMES.csrf).value) {
      clear()
      return
    }
    try {
      const response = await useApi()<AuthResponse>('/auth/refresh', { method: 'POST', body: {} })
      applySession(response)
    } catch {
      clear()
    }
  }

  async function login(email: string, password: string) {
    pending.value = true
    try {
      applySession(
        await useApi()<AuthResponse>('/auth/login', { method: 'POST', body: { email, password } }),
      )
      initialised.value = true
    } finally {
      pending.value = false
    }
  }

  async function register(input: { email: string; password: string; displayName?: string }) {
    pending.value = true
    try {
      applySession(
        await useApi()<AuthResponse>('/auth/register', {
          method: 'POST',
          body: { ...input, acceptTerms: true },
        }),
      )
      initialised.value = true
    } finally {
      pending.value = false
    }
  }

  async function logout() {
    try {
      await useApi()('/auth/logout', { method: 'POST', body: {} })
    } finally {
      clear()
    }
  }

  async function fetchMe() {
    const response = await useApi()<{ user: UserDto }>('/auth/me')
    user.value = response.user
    return response.user
  }

  async function fetchSubscription() {
    if (!isAuthenticated.value) return null
    const response = await useApi()<{ subscription: SubscriptionDto }>('/subscription')
    subscription.value = response.subscription
    return response.subscription
  }

  return {
    user,
    accessToken,
    subscription,
    initialised,
    pending,
    isAuthenticated,
    isPremium,
    isStaff,
    displayName,
    applySession,
    clear,
    bootstrap,
    login,
    register,
    logout,
    fetchMe,
    fetchSubscription,
  }
})
