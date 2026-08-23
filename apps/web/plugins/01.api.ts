import { COOKIE_NAMES } from '@streambox/config'
import type { AuthResponse } from '@streambox/types'
import { useSessionId } from '~/composables/useSession'

/**
 * Shared API client (`$api`).
 *
 * Responsibilities kept in one place:
 *  - base URL and credentials (the httpOnly refresh cookie must travel);
 *  - bearer token injection from the auth store;
 *  - pseudonymous session id + consent header on every request;
 *  - single-flight refresh on 401 with one automatic retry.
 */
export default defineNuxtPlugin((nuxtApp) => {
  const config = useRuntimeConfig()
  const baseURL = config.public.apiBase

  /** Shared promise so concurrent 401s trigger exactly one refresh. */
  let refreshing: Promise<boolean> | null = null

  function csrfHeader(): Record<string, string> {
    const token = useCookie(COOKIE_NAMES.csrf).value
    return token ? { 'x-csrf-token': String(token) } : {}
  }

  async function refreshSession(): Promise<boolean> {
    refreshing ??= (async () => {
      try {
        const response = await $fetch<AuthResponse>('/auth/refresh', {
          baseURL,
          method: 'POST',
          credentials: 'include',
          body: {},
          headers: csrfHeader(),
        })
        useAuthStore().applySession(response)
        return true
      } catch {
        useAuthStore().clear()
        return false
      }
    })()

    try {
      return await refreshing
    } finally {
      refreshing = null
    }
  }

  const raw = $fetch.create({
    baseURL,
    credentials: 'include',
    retry: 0,
    onRequest({ options }) {
      const headers = new Headers(options.headers)

      const auth = useAuthStore()
      if (auth.accessToken) headers.set('authorization', `Bearer ${auth.accessToken}`)

      const sessionId = useSessionId()
      if (sessionId) headers.set('x-session-id', sessionId)

      // Consent travels with every call: the API refuses to contact an ad
      // network without it.
      headers.set('x-consent', useConsentStore().header)

      for (const [key, value] of Object.entries(csrfHeader())) headers.set(key, value)

      // Forward browser cookies during SSR so server-rendered pages see the
      // same session as the client will.
      if (import.meta.server) {
        const cookie = useRequestHeaders(['cookie']).cookie
        if (cookie) headers.set('cookie', cookie)
      }

      options.headers = headers
    },
  })

  const api = (async (request: Parameters<typeof raw>[0], options?: Parameters<typeof raw>[1]) => {
    try {
      return await raw(request, options)
    } catch (error) {
      const status = errorStatus(error)
      const url = String(request)
      // `/auth/*` failures are real failures — refreshing them would loop.
      if (status !== 401 || url.includes('/auth/')) throw error
      if (!(await refreshSession())) throw error
      return await raw(request, options)
    }
  }) as typeof raw

  nuxtApp.provide('api', api)
})

function errorStatus(error: unknown): number | undefined {
  const candidate = error as { statusCode?: number; response?: { status?: number } }
  return candidate?.response?.status ?? candidate?.statusCode
}
