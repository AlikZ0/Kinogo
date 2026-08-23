import type { FastifyPluginAsync } from 'fastify'
import { adStatsQuerySchema, dashboardQuerySchema, paginationSchema } from '@streambox/validation'
import { z } from 'zod'

/** `/admin/dashboard`, `/admin/ad-stats`, `/admin/audit`. */
const dashboardRoutes: FastifyPluginAsync = async (app) => {
  const ctx = app.ctx

  app.get('/dashboard', async (request) => {
    const { days } = dashboardQuerySchema.parse(request.query)
    return { stats: await ctx.services.admin.dashboard(days) }
  })

  app.get('/ad-stats', async (request) => {
    const query = adStatsQuerySchema.parse(request.query)
    return { items: await ctx.services.admin.adStats(query) }
  })

  app.get('/audit', {
    preHandler: app.requireRole('ADMIN'),
  }, async (request) => {
    const query = paginationSchema
      .extend({ entity: z.string().max(60).optional(), actorId: z.string().max(64).optional() })
      .parse(request.query)
    const { items, total } = await ctx.services.admin.auditLog.list(query)
    return {
      items,
      meta: {
        page: query.page,
        perPage: query.perPage,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.perPage)),
        hasNext: query.page * query.perPage < total,
      },
    }
  })
}

export default dashboardRoutes
