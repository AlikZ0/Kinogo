import type { FastifyPluginAsync } from 'fastify'
import type { Prisma } from '@prisma/client'
import { ROLE_RANK } from '@streambox/types'
import { userListQuerySchema, userUpdateSchema } from '@streambox/validation'
import { forbidden, notFound } from '../../lib/errors.js'

/**
 * `/admin/users` — account administration.
 *
 * Two guard rails: an admin can never grant a role above their own, and only a
 * SUPER_ADMIN may touch another admin-level account.
 */
const adminUserRoutes: FastifyPluginAsync = async (app) => {
  const ctx = app.ctx
  const { prisma } = ctx

  app.get('/', async (request) => {
    const query = userListQuerySchema.parse(request.query)
    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      ...(query.plan ? { plan: query.plan } : {}),
      ...(query.q
        ? {
            OR: [
              { email: { contains: query.q, mode: 'insensitive' } },
              { displayName: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    }

    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
        select: {
          id: true,
          email: true,
          displayName: true,
          role: true,
          plan: true,
          emailVerified: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          _count: { select: { watchHistory: true, favorites: true } },
        },
      }),
      prisma.user.count({ where }),
    ])

    return {
      items: items.map((user) => ({
        ...user,
        watchedCount: user._count.watchHistory,
        favoriteCount: user._count.favorites,
      })),
      meta: {
        page: query.page,
        perPage: query.perPage,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.perPage)),
        hasNext: query.page * query.perPage < total,
      },
    }
  })

  app.get<{ Params: { id: string } }>('/:id', async (request) => {
    const user = await prisma.user.findUnique({
      where: { id: request.params.id },
      select: {
        id: true,
        email: true,
        displayName: true,
        role: true,
        plan: true,
        emailVerified: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        subscriptions: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
    })
    if (!user) throw notFound('User')
    return { user }
  })

  app.patch<{ Params: { id: string } }>('/:id', async (request) => {
    const input = userUpdateSchema.parse(request.body)
    const actor = request.auth!
    const target = await prisma.user.findUnique({ where: { id: request.params.id } })
    if (!target) throw notFound('User')

    if (ROLE_RANK[target.role] >= ROLE_RANK.ADMIN && actor.role !== 'SUPER_ADMIN') {
      throw forbidden('Only a super admin can modify an administrator account')
    }
    if (input.role && ROLE_RANK[input.role] > ROLE_RANK[actor.role]) {
      throw forbidden('You cannot grant a role above your own')
    }
    if (target.id === actor.userId && input.isActive === false) {
      throw forbidden('You cannot deactivate your own account')
    }

    const user = await prisma.user.update({
      where: { id: target.id },
      data: {
        ...(input.role ? { role: input.role } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.displayName !== undefined ? { displayName: input.displayName ?? null } : {}),
      },
      select: { id: true, email: true, role: true, isActive: true, displayName: true, plan: true },
    })

    ctx.services.audit.record({
      actorId: actor.userId,
      action: 'user.update',
      entity: 'User',
      entityId: user.id,
      meta: { changes: input },
    })
    await app.invalidateIdentity(user.id)
    // A deactivated or demoted account must lose its live sessions.
    if (input.isActive === false || input.role) await ctx.services.auth.revokeAll(user.id)

    return { user }
  })
}

export default adminUserRoutes
