import type { FastifyPluginAsync } from 'fastify'
import { catalogQuerySchema, relatedQuerySchema } from '@streambox/validation'

/**
 * `/movies` — catalogue, detail page and related titles.
 *
 * All routes are public; `optionalAuth` only enriches the payload with the
 * viewer's resume position and favourite flag.
 */
const movieRoutes: FastifyPluginAsync = async (app) => {
  const ctx = app.ctx

  app.get('/', { preHandler: app.optionalAuth }, async (request) => {
    const query = catalogQuerySchema.parse(request.query)
    return ctx.services.movies.list(query, request.auth?.userId ?? null)
  })

  app.get<{ Params: { id: string } }>(
    '/:id',
    { preHandler: app.optionalAuth },
    async (request) => {
      const movie = await ctx.services.movies.detail(
        request.params.id,
        request.auth?.userId ?? null,
      )

      // A detail view is the canonical "movie_view" signal.
      await Promise.all([
        ctx.services.movies.registerView(movie.id),
        ctx.services.analytics.track(
          {
            type: 'movie_view',
            userId: request.auth?.userId ?? null,
            movieId: movie.id,
            sessionHash: request.sessionHash,
          },
          { consent: request.consent },
        ),
      ])

      return { movie }
    },
  )

  app.get<{ Params: { id: string } }>(
    '/:id/related',
    { preHandler: app.optionalAuth },
    async (request) => {
      const { limit } = relatedQuerySchema.parse(request.query)
      const movie = await ctx.services.movies.detail(request.params.id)
      const items = await ctx.services.movies.related(movie.id, limit)
      return {
        items: request.auth
          ? await ctx.services.movies.attachProgress(items, request.auth.userId)
          : items,
      }
    },
  )
}

export default movieRoutes
