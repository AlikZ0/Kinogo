import { defineStore } from 'pinia'
import { COOKIE_NAMES } from '@streambox/config'
import { ROLE_RANK } from '@streambox/types'
import type { AuthResponse, UserDto } from '@streambox/types'

/**
 * Staff session.
 *
 * The API enforces the real authorisation (MODERATOR floor, ADMIN for
 * destructive routes); this store only decides what the UI offers, so a
 * tampered client gains nothing.
 */
export const useAuthStore = defineStore('auth', () => {
  const user = ref<UserDto | null>(null)
  const accessToken = ref<string | null>(null)
  const initialised = ref(false)
  const pending = ref(false)

  const isAuthenticated = computed(() => Boolean(user.value))
  const isStaff = computed(
    () => Boolean(user.value) && ROLE_RANK[user.value!.role] >= ROLE_RANK.MODERATOR,
  )
  const canManageUsers = computed(
    () => Boolean(user.value) && ROLE_RANK[user.value!.role] >= ROLE_RANK.ADMIN,
  )
  const canDelete = computed(
    () => Boolean(user.value) && ROLE_RANK[user.value!.role] >= ROLE_RANK.ADMIN,
  )

  function applySession(response: AuthResponse) {
    user.value = response.user
    accessToken.value = response.tokens.accessToken
  }

  function clear() {
    user.value = null
    accessToken.value = null
  }

  async function bootstrap() {
    if (initialised.value) return
    initialised.value = true
    if (!useCookie(COOKIE_NAMES.csrf).value) return
    try {
      applySession(
        await useApi()<AuthResponse>('/auth/refresh', { method: 'POST', body: {} }),
      )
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

  async function logout() {
    try {
      await useApi()('/auth/logout', { method: 'POST', body: {} })
    } finally {
      clear()
    }
  }

  return {
    user,
    accessToken,
    initialised,
    pending,
    isAuthenticated,
    isStaff,
    canManageUsers,
    canDelete,
    applySession,
    clear,
    bootstrap,
    login,
    logout,
  }
})
