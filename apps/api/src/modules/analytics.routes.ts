import type { FastifyPluginAsync } from 'fastify'
import { analyticsBatchSchema, analyticsEventSchema } from '@streambox/validation'

/**
 * `/analytics/events`
 *
 * First-party telemetry only. Events are stored with a salted session hash;
 * without analytics consent the visitor-linked fields are dropped and the row
 * is kept anonymous (see AnalyticsService).
 */
const analyticsRoutes: FastifyPluginAsync = async (app) => {
  const ctx = app.ctx

  app.post('/events', {
    preHandler: app.optionalAuth,
    config: { rateLimit: { max: 300, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    if (!ctx.services.analytics.enabled) {
      return reply.status(202).send({ accepted: 0, disabled: true })
    }

    const body = request.body as unknown
    const parsed =
      body && typeof body === 'object' && 'events' in (body as object)
        ? analyticsBatchSchema.parse(body)
        : { events: [analyticsEventSchema.parse(body)] }

    await ctx.services.analytics.trackBatch(
      parsed.events.map((event) => ({
        type: event.type,
        userId: request.auth?.userId ?? null,
        sessionHash: request.sessionHash,
        movieId: event.movieId ?? null,
        path: event.path ?? null,
        props: event.props,
      })),
      { consent: request.consent },
    )

    return reply.status(202).send({ accepted: parsed.events.length })
  })
}

export default analyticsRoutes
