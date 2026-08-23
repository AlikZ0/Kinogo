import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'

const ROW_LIMIT = 18

const homeQuerySchema = z.object({
  /** Number of genre rails to include below the main rows. */
  genreRows: z.coerce.number().int().min(0).max(6).default(3),
})

/**
 * `/home` — one request that fills the entire landing page.
 *
 * Bundling the rows avoids a waterfall of six round trips on first paint,
 * which matters most on mobile connections.
 */
const homeRoutes: FastifyPluginAsync = async (app) => {
  const ctx = app.ctx

  app.get('/', { preHandler: app.optionalAuth }, async (request) => {
    const { genreRows } = homeQuerySchema.parse(request.query)
    const userId = request.auth?.userId ?? null

    const [hero, trending, popular, newReleases, topRated, genres, continueWatching, recommended] =
      await Promise.all([
        ctx.services.movies.hero(),
        ctx.services.movies.trending(ROW_LIMIT),
        ctx.services.movies.popular(ROW_LIMIT),
        ctx.services.movies.newReleases(ROW_LIMIT),
        ctx.services.movies.topRated(ROW_LIMIT),
        ctx.services.movies.genres(),
        userId ? ctx.services.watch.continueWatching(userId, 12) : Promise.resolve([]),
        ctx.services.recommendations.forUser(userId, ROW_LIMIT),
      ])

    const genreRails = await Promise.all(
      genres
        .filter((genre) => (genre.movieCount ?? 0) > 0)
        .slice(0, genreRows)
        .map(async (genre) => ({
          genre,
          items: await ctx.services.recommendations.byGenre(genre.slug, ROW_LIMIT),
        })),
    )

    return {
      hero,
      continueWatching,
      trending,
      popular,
      newReleases,
      topRated,
      recommended,
      genres,
      genreRails,
    }
  })
}

export default homeRoutes
