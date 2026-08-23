/**
 * robots.txt
 *
 * Player, account and auth routes are excluded: they are personal, carry
 * short-lived signed URLs, and have nothing to offer a crawler.
 */
export default defineEventHandler((event) => {
  const siteUrl = useRuntimeConfig(event).public.siteUrl
  setHeader(event, 'content-type', 'text/plain; charset=utf-8')
  setHeader(event, 'cache-control', 'public, max-age=3600')

  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /watch/',
    'Disallow: /account',
    'Disallow: /history',
    'Disallow: /favorites',
    'Disallow: /login',
    'Disallow: /register',
    'Disallow: /forgot-password',
    'Disallow: /reset-password',
    'Disallow: /verify-email',
    'Disallow: /premium/checkout',
    'Disallow: /premium/success',
    'Disallow: /search',
    '',
    `Sitemap: ${siteUrl.replace(/\/+$/, '')}/sitemap.xml`,
    '',
  ].join('\n')
})
