import { fileURLToPath } from 'node:url'

/**
 * StreamBox web app.
 *
 * SSR is on: movie pages need crawlable metadata and a fast first paint on
 * mobile connections. Everything the browser is allowed to know lives under
 * `runtimeConfig.public`; provider secrets stay in the API.
 */
export default defineNuxtConfig({
  compatibilityDate: '2024-11-01',
  srcDir: '.',

  modules: ['@nuxtjs/tailwindcss', '@pinia/nuxt', '@vueuse/nuxt'],

  // Components are grouped in folders for readability, but referenced by their
  // plain names (`<MovieCard>`, not `<MovieMovieCard>`).
  components: [{ path: '~/components', pathPrefix: false }],

  // Workspace packages ship TypeScript/SFC sources.
  build: {
    transpile: ['@streambox/ui'],
  },

  tailwindcss: {
    // main.css owns the @tailwind directives, so the module must not inject
    // its own default stylesheet as well.
    cssPath: ['~/assets/css/main.css', { injectPosition: 'first' }],
    configPath: 'tailwind.config.js',
    viewer: false,
  },

  runtimeConfig: {
    public: {
      apiBase: process.env.NUXT_PUBLIC_API_BASE || 'http://localhost:4000',
      siteUrl: process.env.NUXT_PUBLIC_SITE_URL || 'http://localhost:3000',
      siteName: process.env.NUXT_PUBLIC_SITE_NAME || 'StreamBox',
      adProvider: process.env.NUXT_PUBLIC_AD_PROVIDER || 'mock',
      adClientId: process.env.NUXT_PUBLIC_AD_CLIENT_ID || '',
      consentRequired: (process.env.NUXT_PUBLIC_CONSENT_REQUIRED ?? 'true') !== 'false',
      analyticsEnabled: (process.env.NUXT_PUBLIC_ANALYTICS_ENABLED ?? 'true') !== 'false',
    },
  },

  app: {
    head: {
      htmlAttrs: { lang: 'en', class: 'dark' },
      meta: [
        { charset: 'utf-8' },
        // `viewport-fit=cover` is what makes the iOS safe-area insets usable.
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, viewport-fit=cover',
        },
        { name: 'theme-color', content: '#05070d' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' },
        { name: 'format-detection', content: 'telephone=no' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'apple-touch-icon', href: '/favicon.svg' },
        { rel: 'manifest', href: '/manifest.webmanifest' },
      ],
    },
    pageTransition: { name: 'page', mode: 'out-in' },
  },

  routeRules: {
    // Landing and catalogue are cacheable at the edge; personalised rows are
    // fetched client-side after hydration.
    '/': { swr: 60 },
    '/movies': { swr: 60 },
    '/movie/**': { swr: 300 },
    '/privacy': { prerender: true },
    '/terms': { prerender: true },
    '/cookie-policy': { prerender: true },
    '/advertising': { prerender: true },
    // Player and account pages are always personal.
    '/watch/**': { ssr: false },
    '/account/**': { ssr: false },
    '/history': { ssr: false },
    '/favorites': { ssr: false },
    '/premium/**': { ssr: false },
  },

  nitro: {
    compressPublicAssets: true,
  },

  vite: {
    resolve: {
      alias: {
        '@streambox/ui': fileURLToPath(new URL('../../packages/ui/src', import.meta.url)),
      },
    },
    build: {
      // Keep hls.js out of the entry chunk — only the player needs it.
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('hls.js')) return 'hls'
          },
        },
      },
    },
  },

  typescript: {
    strict: true,
    // Type errors are surfaced by `pnpm typecheck`, not by dev-server rebuilds.
    typeCheck: false,
  },

  experimental: {
    payloadExtraction: true,
  },
})
