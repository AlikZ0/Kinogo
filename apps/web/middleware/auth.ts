/**
 * Route guard for signed-in pages.
 *
 * The session lives in memory, so on a hard reload we must wait for the
 * refresh-cookie exchange before deciding to redirect.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return

  const auth = useAuthStore()
  if (!auth.initialised) await auth.bootstrap()
  if (auth.isAuthenticated) return

  return navigateTo(`/login?redirect=${encodeURIComponent(to.fullPath)}`, { replace: true })
})
