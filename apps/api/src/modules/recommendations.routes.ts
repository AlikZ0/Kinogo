import type { FastifyPluginAsync } from 'fastify'
import { recommendationQuerySchema } from '@streambox/validation'

/**
 * `/recommendations`
 *
 * Content-based scoring today (genre affinity + popularity + rating +
 * recency). Swapping in an ML ranker means reimplementing
 * `RecommendationService.forUser` — this route does not change.
 */
const recommendationRoutes: FastifyPluginAsync = async (app) => {
  app.get('/', { preHandler: app.optionalAuth }, async (request) => {
    const { limit } = recommendationQuerySchema.parse(request.query)
    const items = await app.ctx.services.recommendations.forUser(
      request.auth?.userId ?? null,
      limit,
    )
    return { items }
  })
}

export default recommendationRoutes
