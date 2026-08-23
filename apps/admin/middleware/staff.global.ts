/**
 * Global guard: everything except the sign-in page requires a staff session.
 *
 * This is a UX guard only — the API rejects unauthorised calls regardless.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  if (to.path === '/login') return

  const auth = useAuthStore()
  if (!auth.initialised) await auth.bootstrap()

  if (!auth.isAuthenticated) {
    return navigateTo(`/login?redirect=${encodeURIComponent(to.fullPath)}`, { replace: true })
  }
  if (!auth.isStaff) {
    return navigateTo('/login?denied=1', { replace: true })
  }
})
