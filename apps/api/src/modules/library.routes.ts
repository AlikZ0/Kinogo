import type { FastifyPluginAsync } from 'fastify'
import { favoritesQuerySchema, historyQuerySchema } from '@streambox/validation'

/** `/history` and `/favorites` — the signed-in viewer's personal library. */
const libraryRoutes: FastifyPluginAsync = async (app) => {
  const ctx = app.ctx

  /* -------------------------------------------------------------- history */

  app.get('/history', { preHandler: app.authenticate }, async (request) => {
    const query = historyQuerySchema.parse(request.query)
    return ctx.services.watch.history(request.auth!.userId, query)
  })

  app.get('/history/continue', { preHandler: app.authenticate }, async (request) => ({
    items: await ctx.services.watch.continueWatching(request.auth!.userId, 12),
  }))

  app.delete<{ Params: { movieId: string } }>(
    '/history/:movieId',
    { preHandler: app.authenticate },
    async (request) => {
      await ctx.services.watch.deleteHistoryEntry(request.auth!.userId, request.params.movieId)
      return { success: true }
    },
  )

  app.delete('/history', { preHandler: app.authenticate }, async (request) => ({
    removed: await ctx.services.watch.clearHistory(request.auth!.userId),
  }))

  /* ------------------------------------------------------------ favorites */

  app.get('/favorites', { preHandler: app.authenticate }, async (request) => {
    const query = favoritesQuerySchema.parse(request.query)
    return ctx.services.favorites.list(request.auth!.userId, query)
  })

  app.get('/favorites/ids', { preHandler: app.authenticate }, async (request) => ({
    ids: await ctx.services.favorites.ids(request.auth!.userId),
  }))

  app.post<{ Params: { movieId: string } }>(
    '/favorites/:movieId',
    { preHandler: app.authenticate },
    async (request, reply) => {
      const item = await ctx.services.favorites.add(request.auth!.userId, request.params.movieId, {
        sessionHash: request.sessionHash,
        consent: request.consent,
      })
      return reply.status(201).send({ item })
    },
  )

  app.delete<{ Params: { movieId: string } }>(
    '/favorites/:movieId',
    { preHandler: app.authenticate },
    async (request) =>
      ctx.services.favorites.remove(request.auth!.userId, request.params.movieId, {
        sessionHash: request.sessionHash,
        consent: request.consent,
      }),
  )
}

export default libraryRoutes
