import type { FastifyPluginAsync } from 'fastify'
import { autocompleteQuerySchema, searchQuerySchema } from '@streambox/validation'

/**
 * `/search` — full search plus a lightweight autocomplete endpoint.
 *
 * Matches title, original title, description, genre name and a 4-digit year.
 */
const searchRoutes: FastifyPluginAsync = async (app) => {
  const ctx = app.ctx

  app.get('/', { preHandler: app.optionalAuth }, async (request) => {
    const query = searchQuerySchema.parse(request.query)
    const result = await ctx.services.movies.search(query)

    await ctx.services.analytics.track(
      {
        type: 'search',
        userId: request.auth?.userId ?? null,
        sessionHash: request.sessionHash,
        // The term itself is a search query, not personal data; results count
        // helps spot zero-result queries.
        props: { query: query.q, results: result.meta.total },
      },
      { consent: request.consent },
    )

    return result
  })

  app.get('/autocomplete', {
    config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
  }, async (request) => {
    const { q, limit } = autocompleteQuerySchema.parse(request.query)
    return { items: await ctx.services.movies.autocomplete(q, limit) }
  })
}

export default searchRoutes
