import type { GenreDto, MovieSummary, Paginated } from '@streambox/types'

/**
 * Sitemap generated from the published catalogue.
 *
 * Pages are pulled straight from the API, capped so the document stays within
 * the 50k-URL limit, and cached at the edge for an hour.
 */
const MAX_PAGES = 40
const PER_PAGE = 60

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const siteUrl = config.public.siteUrl.replace(/\/+$/, '')
  const apiBase = config.public.apiBase.replace(/\/+$/, '')

  const entries: Array<{ loc: string; changefreq: string; priority: string; lastmod?: string }> = [
    { loc: `${siteUrl}/`, changefreq: 'hourly', priority: '1.0' },
    { loc: `${siteUrl}/movies`, changefreq: 'hourly', priority: '0.9' },
    { loc: `${siteUrl}/premium`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${siteUrl}/privacy`, changefreq: 'yearly', priority: '0.3' },
    { loc: `${siteUrl}/terms`, changefreq: 'yearly', priority: '0.3' },
    { loc: `${siteUrl}/cookie-policy`, changefreq: 'yearly', priority: '0.3' },
    { loc: `${siteUrl}/advertising`, changefreq: 'yearly', priority: '0.3' },
  ]

  try {
    const genres = await $fetch<{ items: GenreDto[] }>(`${apiBase}/genres`)
    for (const genre of genres.items) {
      entries.push({
        loc: `${siteUrl}/movies?genre=${encodeURIComponent(genre.slug)}`,
        changefreq: 'daily',
        priority: '0.6',
      })
    }

    for (let page = 1; page <= MAX_PAGES; page++) {
      const batch = await $fetch<Paginated<MovieSummary>>(`${apiBase}/movies`, {
        query: { page, perPage: PER_PAGE, sort: 'newest' },
      })
      for (const movie of batch.items) {
        entries.push({
          loc: `${siteUrl}/movie/${movie.slug}`,
          changefreq: 'weekly',
          priority: '0.8',
        })
      }
      if (!batch.meta.hasNext) break
    }
  } catch {
    // A sitemap missing its catalogue is still better than a 500.
  }

  setHeader(event, 'content-type', 'application/xml; charset=utf-8')
  setHeader(event, 'cache-control', 'public, max-age=3600')

  const body = entries
    .map(
      (entry) =>
        `  <url><loc>${escapeXml(entry.loc)}</loc><changefreq>${entry.changefreq}</changefreq><priority>${entry.priority}</priority></url>`,
    )
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`
})

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}
