import type { FastifyPluginAsync } from 'fastify'
import type { Prisma } from '@prisma/client'
import { placementCreateSchema, placementUpdateSchema } from '@streambox/validation'
import { notFound } from '../../lib/errors.js'

/**
 * `/admin/placements` — advertising management.
 *
 * Provider, enabled flag and per-placement frequency overrides are all data,
 * so switching networks or tightening caps needs no deploy.
 */
const adminAdRoutes: FastifyPluginAsync = async (app) => {
  const ctx = app.ctx
  const { prisma } = ctx

  app.get('/', async () => ({
    items: await prisma.adPlacement.findMany({ orderBy: [{ type: 'asc' }, { name: 'asc' }] }),
    /** Effective global policy, for the UI to show what an override changes. */
    policy: ctx.services.ads.policy,
    providers: [...ctx.providers.ads.keys()],
  }))

  app.post('/', async (request, reply) => {
    const input = placementCreateSchema.parse(request.body)
    const placement = await prisma.adPlacement.create({
      data: {
        name: input.name,
        slug: input.slug,
        type: input.type,
        provider: input.provider,
        enabled: input.enabled,
        config: input.config as Prisma.InputJsonValue,
      },
    })
    ctx.services.audit.record({
      actorId: request.auth!.userId,
      action: 'placement.create',
      entity: 'AdPlacement',
      entityId: placement.id,
      meta: { slug: placement.slug, type: placement.type },
    })
    await ctx.services.ads.invalidatePlacements()
    return reply.status(201).send({ placement })
  })

  app.patch<{ Params: { id: string } }>('/:id', async (request) => {
    const input = placementUpdateSchema.parse(request.body)
    const existing = await prisma.adPlacement.findUnique({ where: { id: request.params.id } })
    if (!existing) throw notFound('Ad placement')

    const placement = await prisma.adPlacement.update({
      where: { id: existing.id },
      data: {
        ...(input.name ? { name: input.name } : {}),
        ...(input.slug ? { slug: input.slug } : {}),
        ...(input.type ? { type: input.type } : {}),
        ...(input.provider ? { provider: input.provider } : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.config ? { config: input.config as Prisma.InputJsonValue } : {}),
      },
    })

    ctx.services.audit.record({
      actorId: request.auth!.userId,
      action: 'placement.update',
      entity: 'AdPlacement',
      entityId: placement.id,
      meta: { changes: Object.keys(input) },
    })
    await ctx.services.ads.invalidatePlacements()
    return { placement }
  })

  app.delete<{ Params: { id: string } }>('/:id', {
    preHandler: app.requireRole('ADMIN'),
  }, async (request) => {
    await prisma.adPlacement.delete({ where: { id: request.params.id } })
    ctx.services.audit.record({
      actorId: request.auth!.userId,
      action: 'placement.delete',
      entity: 'AdPlacement',
      entityId: request.params.id,
    })
    await ctx.services.ads.invalidatePlacements()
    return { success: true }
  })
}

export default adminAdRoutes
