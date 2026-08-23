import type { Role, SubscriptionPlan } from '@streambox/types'
import type { AppContext } from './context.js'

/** Identity resolved for the current request. */
export interface AuthContext {
  userId: string
  email: string
  role: Role
  plan: SubscriptionPlan
  isPremium: boolean
}

declare module 'fastify' {
  interface FastifyInstance {
    ctx: AppContext
    /** Rejects the request when no valid access token is present. */
    authenticate: import('fastify').preHandlerHookHandler
    /** Populates `request.auth` when a token is present; never rejects. */
    optionalAuth: import('fastify').preHandlerHookHandler
    /** RBAC guard factory: `app.requireRole('ADMIN')`. */
    requireRole(role: Role): import('fastify').preHandlerHookHandler
    /** Drops the cached identity after a role or entitlement change. */
    invalidateIdentity(userId: string): Promise<void>
  }

  interface FastifyRequest {
    auth: AuthContext | null
    /** Salted hash of the client session id header (pseudonymous). */
    sessionHash: string | null
    /** Salted hash of the client IP, used for signed URLs and audit logs. */
    clientHash: string | null
    consent: { analytics: boolean; advertising: boolean }
    /** Exact JSON bytes as received — required for webhook signatures. */
    rawBody?: string
  }
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string; role: Role; plan: SubscriptionPlan }
    user: { sub: string; role: Role; plan: SubscriptionPlan }
  }
}
