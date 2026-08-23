import type { FastifyPluginAsync } from 'fastify'
import { playbackQuerySchema, progressSchema } from '@streambox/validation'
import type { AdViewer } from '../services/AdService.js'

/**
 * `/watch/*` — playback tickets and progress reporting.
 *
 * The signed manifest URL is minted server-side by the configured
 * VideoProvider; the client never sees provider credentials, and the ad break
 * schedule is attached from AdService so the player cannot opt out of it.
 */
const watchRoutes: FastifyPluginAsync = async (app) => {
  const ctx = app.ctx

  app.get<{ Params: { movieId: string } }>(
    '/:movieId',
    { preHandler: app.optionalAuth },
    async (request) => {
      const query = playbackQuerySchema.parse(request.query)
      const viewer = {
        id: request.auth?.userId ?? null,
        plan: request.auth?.plan ?? 'FREE',
        clientHash: request.clientHash,
        sessionHash: request.sessionHash,
        consent: request.consent,
      } as const

      const playback = await ctx.services.watch.getPlayback(request.params.movieId, viewer, {
        episodeId: query.episodeId,
      })

      const adViewer: AdViewer = {
        userId: viewer.id,
        plan: viewer.plan,
        sessionHash: request.sessionHash,
        consent: request.consent,
        mobile: isMobile(request.headers['user-agent']),
      }
      playback.adBreaks = await ctx.services.ads.planBreaks(adViewer, {
        movieId: playback.movieId,
        durationSeconds: playback.duration,
      })

      return { playback }
    },
  )

  app.post<{ Params: { movieId: string } }>(
    '/:movieId/progress',
    {
      preHandler: app.authenticate,
      // The player heartbeats every 15s; allow bursts without throttling it.
      config: { rateLimit: { max: 240, timeWindow: '1 minute' } },
    },
    async (request) => {
      const input = progressSchema.parse(request.body)
      const item = await ctx.services.watch.saveProgress(
        request.auth!.userId,
        request.params.movieId,
        input,
        {
          id: request.auth!.userId,
          plan: request.auth!.plan,
          sessionHash: request.sessionHash,
          consent: request.consent,
        },
      )
      return { item }
    },
  )
}

/** Coarse device hint used only to pick an ad creative size. */
function isMobile(userAgent: string | undefined): boolean {
  if (!userAgent) return false
  return /android|iphone|ipad|ipod|mobile/i.test(userAgent)
}

export default watchRoutes
