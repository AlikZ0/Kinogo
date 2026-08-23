import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import { COOKIE_NAMES } from '@streambox/config'
import { adEventBatchSchema, adEventSchema, adSlotQuerySchema, consentSchema } from '@streambox/validation'
import type { AdViewer } from '../services/AdService.js'

/**
 * `/ads/*` and `/consent`
 *
 * The client asks for a placement by slug and gets either a creative or an
 * explicit reason for the blank (premium, capped, no consent, no fill), which
 * keeps the decision auditable instead of hidden in the UI.
 */
const adRoutes: FastifyPluginAsync = async (app) => {
  const ctx = app.ctx

  function viewerFrom(request: FastifyRequest): AdViewer {
    return {
      userId: request.auth?.userId ?? null,
      plan: request.auth?.plan ?? 'FREE',
      sessionHash: request.sessionHash,
      consent: request.consent,
      mobile: /android|iphone|ipad|ipod|mobile/i.test(String(request.headers['user-agent'] ?? '')),
    }
  }

  app.get<{ Params: { placement: string } }>(
    '/:placement',
    { preHandler: app.optionalAuth },
    async (request) => {
      const query = adSlotQuerySchema.parse(request.query)
      return ctx.services.ads.getSlot(request.params.placement, viewerFrom(request), {
        movieId: query.movieId ?? null,
        positionSeconds: query.positionSeconds ?? null,
      })
    },
  )

  /** Accepts a single event or a batch — the player sends batches. */
  app.post('/events', {
    preHandler: app.optionalAuth,
    config: { rateLimit: { max: 300, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const body = request.body as unknown
    const parsed =
      body && typeof body === 'object' && 'events' in (body as object)
        ? adEventBatchSchema.parse(body)
        : { events: [adEventSchema.parse(body)] }

    const result = await ctx.services.ads.trackEvents(parsed.events, viewerFrom(request))

    // Mirror the two revenue-relevant events into first-party analytics.
    const mirrored = parsed.events.filter((event) =>
      event.eventType === 'AD_IMPRESSION' || event.eventType === 'AD_CLICK',
    )
    if (mirrored.length > 0) {
      await ctx.services.analytics.trackBatch(
        mirrored.map((event) => ({
          type: event.eventType === 'AD_IMPRESSION' ? 'ad_impression' : 'ad_click',
          userId: request.auth?.userId ?? null,
          movieId: event.movieId ?? null,
          sessionHash: request.sessionHash,
          props: { placementId: event.placementId },
        })),
        { consent: request.consent },
      )
    }

    return reply.status(202).send(result)
  })

  /** Placement inventory, so the frontend knows which slots exist. */
  app.get('/placements/list', async () => {
    const placements = await ctx.services.ads.listPlacements()
    return {
      items: placements
        .filter((placement) => placement.enabled)
        .map((placement) => ({
          id: placement.id,
          slug: placement.slug,
          type: placement.type,
          provider: placement.provider,
        })),
      policy: {
        maxPrerollPerSession: ctx.services.ads.policy.MAX_PREROLL_PER_SESSION,
        maxMidrollPerHour: ctx.services.ads.policy.MAX_MIDROLL_PER_HOUR,
        cooldownSeconds: ctx.services.ads.policy.AD_COOLDOWN_SECONDS,
        skipAfterSeconds: ctx.services.ads.policy.SKIP_AFTER_SECONDS,
      },
    }
  })
}

/** `/consent` — records the visitor's cookie/advertising choices. */
export const consentRoutes: FastifyPluginAsync = async (app) => {
  const ctx = app.ctx

  app.get('/', { preHandler: app.optionalAuth }, async (request) => {
    const state = await ctx.services.consent.latest({
      userId: request.auth?.userId ?? null,
      sessionHash: request.sessionHash,
    })
    return { consent: state, required: ctx.services.consent.required, version: ctx.services.consent.version }
  })

  app.post('/', { preHandler: app.optionalAuth }, async (request, reply) => {
    const input = consentSchema.parse(request.body)
    const state = await ctx.services.consent.save(
      { ...input, version: ctx.services.consent.version },
      { userId: request.auth?.userId ?? null, sessionHash: request.sessionHash },
    )

    /*
     * Mirror into a first-party cookie so SSR can decide before hydration.
     * The value is passed as plain JSON: @fastify/cookie URI-encodes it, and
     * pre-encoding here would double-encode it and break the client parse.
     */
    reply.setCookie(
      COOKIE_NAMES.consent,
      JSON.stringify({
        analytics: state.analytics,
        advertising: state.advertising,
        version: state.version,
      }),
      {
        httpOnly: false,
        sameSite: 'lax',
        secure: ctx.env.COOKIE_SECURE,
        path: '/',
        maxAge: 180 * 86_400,
      },
    )

    return { consent: state }
  })
}

export default adRoutes
