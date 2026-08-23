import { fileURLToPath } from 'node:url'

/**
 * StreamBox admin panel.
 *
 * SPA-only (`ssr: false`): every screen is authenticated and personal, so
 * server rendering would add nothing but a cache hazard. It is deployed as a
 * separate app so the public site and the back office can scale — and be
 * network-restricted — independently.
 */
export default defineNuxtConfig({
  compatibilityDate: '2024-11-01',
  ssr: false,

  modules: ['@nuxtjs/tailwindcss', '@pinia/nuxt', '@vueuse/nuxt'],
  components: [{ path: '~/components', pathPrefix: false }],
  build: { transpile: ['@streambox/ui'] },

  tailwindcss: {
    cssPath: ['~/assets/css/main.css', { injectPosition: 'first' }],
    configPath: 'tailwind.config.js',
    viewer: false,
  },

  runtimeConfig: {
    public: {
      apiBase: process.env.NUXT_PUBLIC_API_BASE || 'http://localhost:4000',
      siteUrl: process.env.NUXT_PUBLIC_SITE_URL || 'http://localhost:3000',
    },
  },

  app: {
    head: {
      title: 'StreamBox Admin',
      htmlAttrs: { lang: 'en', class: 'dark' },
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'theme-color', content: '#05070d' },
        // A back office must never be indexed.
        { name: 'robots', content: 'noindex,nofollow' },
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },

  vite: {
    resolve: {
      alias: {
        '@streambox/ui': fileURLToPath(new URL('../../packages/ui/src', import.meta.url)),
      },
    },
  },

  typescript: { strict: true, typeCheck: false },
})
