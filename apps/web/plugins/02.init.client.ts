/**
 * Client bootstrap.
 *
 * The session is restored *after* mount on purpose: awaiting it here would let
 * the first client render see a signed-in user while the server HTML was
 * rendered anonymously, which Vue reports as a hydration mismatch.
 */
export default defineNuxtPlugin((nuxtApp) => {
  const auth = useAuthStore()
  const analytics = useAnalytics()
  const router = useRouter()

  nuxtApp.hook('app:mounted', () => {
    void auth.bootstrap()
    analytics.trackPageView(router.currentRoute.value.fullPath)
  })

  router.afterEach((to) => {
    analytics.trackPageView(to.fullPath)
  })
})
