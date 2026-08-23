import { COOKIE_NAMES } from '@streambox/config'
import type { AuthResponse } from '@streambox/types'

/**
 * Admin API client. Same contract as the public app: bearer token from the
 * store, single-flight refresh on 401, CSRF header for cookie-only calls.
 */
export default defineNuxtPlugin((nuxtApp) => {
  const baseURL = useRuntimeConfig().public.apiBase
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
      const token = useAuthStore().accessToken
      if (token) headers.set('authorization', `Bearer ${token}`)
      for (const [key, value] of Object.entries(csrfHeader())) headers.set(key, value)
      options.headers = headers
    },
  })

  const api = (async (request: Parameters<typeof raw>[0], options?: Parameters<typeof raw>[1]) => {
    try {
      return await raw(request, options)
    } catch (error) {
      const status =
        (error as { response?: { status?: number }; statusCode?: number })?.response?.status ??
        (error as { statusCode?: number })?.statusCode
      if (status !== 401 || String(request).includes('/auth/')) throw error
      if (!(await refreshSession())) throw error
      return await raw(request, options)
    }
  }) as typeof raw

  nuxtApp.provide('api', api)
})
