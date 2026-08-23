/**
 * Client bootstrap.
 *
 * The session is restored *after* mount on purpose: awaiting it here would let
 * the first client render see a signed-in user while the server HTML was
 * rendered anonymously, which Vue reports as a hydration mismatch.
 */
export default defineNuxtPlugin((nuxtApp) => {
  // Must run before the first client render so a returning visitor with a
  // consent cookie never sees the banner again, even on a cached page.
  useConsentStore().hydrateFromDocument()

  const auth = useAuthStore()
  const analytics = useAnalytics()
  const router = useRouter()

  nuxtApp.hook('app:mounted', () => {
    /*
     * Marks the document as interactive. Useful for synthetic monitoring and
     * required by the end-to-end suite: filling a form before Vue has bound its
     * models silently discards the input.
     */
    document.documentElement.dataset.hydrated = 'true'

    void auth.bootstrap()
    analytics.trackPageView(router.currentRoute.value.fullPath)
  })

  router.afterEach((to) => {
    analytics.trackPageView(to.fullPath)
  })
})
