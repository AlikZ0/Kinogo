import type { FastifyReply, FastifyRequest } from 'fastify'
import { COOKIE_NAMES } from '@streambox/config'
import type { AuthResponse, SubscriptionPlan } from '@streambox/types'
import type { User } from '@prisma/client'
import { randomToken } from '../lib/crypto.js'
import { parseDurationSeconds } from '../lib/duration.js'
import type { AppContext } from '../context.js'

/** Shared cookie + token plumbing for every auth endpoint. */
export function sessionHelpers(ctx: AppContext) {
  const { env } = ctx

  const cookieOptions = (maxAgeSeconds: number) => ({
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.COOKIE_SECURE,
    path: '/',
    domain: env.COOKIE_DOMAIN === 'localhost' ? undefined : env.COOKIE_DOMAIN,
    maxAge: maxAgeSeconds,
  })

  return {
    /** Sets the httpOnly refresh cookie plus its readable CSRF partner. */
    setSessionCookies(reply: FastifyReply, refreshToken: string, expiresAt: Date) {
      const maxAge = Math.max(60, Math.floor((expiresAt.getTime() - Date.now()) / 1000))
      reply.setCookie(COOKIE_NAMES.refreshToken, refreshToken, cookieOptions(maxAge))
      reply.setCookie(COOKIE_NAMES.csrf, randomToken(16), {
        ...cookieOptions(maxAge),
        httpOnly: false,
      })
    },

    clearSessionCookies(reply: FastifyReply) {
      const base = { path: '/', domain: env.COOKIE_DOMAIN === 'localhost' ? undefined : env.COOKIE_DOMAIN }
      reply.clearCookie(COOKIE_NAMES.refreshToken, base)
      reply.clearCookie(COOKIE_NAMES.csrf, base)
    },

    readRefreshToken(request: FastifyRequest, bodyToken?: string): string | undefined {
      return bodyToken ?? request.cookies[COOKIE_NAMES.refreshToken]
    },

    /** Builds the auth payload, signing a fresh access token. */
    async buildAuthResponse(
      request: FastifyRequest,
      user: User,
      refreshToken: string,
    ): Promise<AuthResponse> {
      const isPremium = await ctx.services.subscriptions.isPremium(user.id)
      const plan: SubscriptionPlan = isPremium ? 'PREMIUM' : 'FREE'
      const accessToken = await request.server.jwt.sign({
        sub: user.id,
        role: user.role,
        plan,
      })
      return {
        user: ctx.services.auth.toDto({ ...user, plan }, isPremium),
        tokens: {
          accessToken,
          refreshToken,
          expiresIn: parseDurationSeconds(env.JWT_ACCESS_TTL, 900),
        },
      }
    },
  }
}
