import fp from 'fastify-plugin'
import jwt from '@fastify/jwt'
import { ROLE_RANK, type Role } from '@streambox/types'
import { forbidden, unauthorized } from '../lib/errors.js'
import type { AuthContext } from '../types.js'

/** Cached identity lookup TTL — keeps hot paths off the database. */
const IDENTITY_CACHE_SECONDS = 30

/**
 * JWT access tokens plus the RBAC guards.
 *
 * The token carries only `sub`, `role` and `plan`; the authoritative role and
 * entitlement are re-read (briefly cached) so a revoked admin or an expired
 * subscription takes effect within seconds rather than at token expiry.
 */
export default fp(
  async (app) => {
    const { env, prisma, cache } = app.ctx

    await app.register(jwt, {
      secret: env.JWT_SECRET,
      sign: { expiresIn: env.JWT_ACCESS_TTL, iss: 'streambox' },
      verify: { allowedIss: 'streambox' },
    })

    app.decorateRequest('auth', null)

    async function resolve(userId: string): Promise<AuthContext | null> {
      const cacheKey = `identity:${userId}`
      const cached = await cache.get<AuthContext>(cacheKey)
      if (cached) return cached

      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          role: true,
          plan: true,
          isActive: true,
          subscriptions: {
            where: {
              plan: 'PREMIUM',
              status: 'ACTIVE',
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
            select: { id: true },
            take: 1,
          },
        },
      })
      if (!user || !user.isActive) return null

      const identity: AuthContext = {
        userId: user.id,
        email: user.email,
        role: user.role,
        plan: user.subscriptions.length > 0 ? 'PREMIUM' : 'FREE',
        isPremium: user.subscriptions.length > 0,
      }
      await cache.set(cacheKey, identity, IDENTITY_CACHE_SECONDS)
      return identity
    }

    /** Called after any change that affects role or entitlement. */
    app.decorate('invalidateIdentity', async (userId: string) => {
      await cache.del(`identity:${userId}`)
    })

    app.decorate('authenticate', async (request) => {
      try {
        await request.jwtVerify()
      } catch {
        throw unauthorized('A valid access token is required', 'TOKEN_INVALID')
      }
      const identity = await resolve(request.user.sub)
      if (!identity) throw unauthorized('Account is unavailable', 'ACCOUNT_UNAVAILABLE')
      request.auth = identity
    })

    app.decorate('optionalAuth', async (request) => {
      if (!request.headers.authorization) return
      try {
        await request.jwtVerify()
      } catch {
        // An expired token on a public route is not an error; stay anonymous.
        return
      }
      request.auth = await resolve(request.user.sub)
    })

    app.decorate('requireRole', (role: Role) => {
      return async function roleGuard(request) {
        if (!request.auth) throw unauthorized()
        if (ROLE_RANK[request.auth.role] < ROLE_RANK[role]) {
          throw forbidden('This action requires elevated permissions', 'INSUFFICIENT_ROLE')
        }
      }
    })
  },
  { name: 'auth', dependencies: ['context', 'security'] },
)
