import type { FastifyPluginAsync } from 'fastify'
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from '@streambox/validation'
import { unauthorized } from '../lib/errors.js'
import { sessionHelpers } from './session.js'

/**
 * `/auth/*`
 *
 * Registration, login, refresh-token rotation, logout and account recovery.
 * Auth endpoints get their own, much stricter rate limit.
 */
const authRoutes: FastifyPluginAsync = async (app) => {
  const ctx = app.ctx
  const session = sessionHelpers(ctx)

  const strictLimit = {
    config: {
      rateLimit: { max: ctx.env.AUTH_RATE_LIMIT_MAX, timeWindow: '1 minute' },
    },
  }

  app.post('/register', strictLimit, async (request, reply) => {
    const input = registerSchema.parse(request.body)
    const result = await ctx.services.auth.register(input, {
      ip: request.ip,
      userAgent: request.headers['user-agent'] ?? null,
    })
    session.setSessionCookies(reply, result.refreshToken, result.refreshExpiresAt)
    return reply.status(201).send(
      await session.buildAuthResponse(request, result.user, result.refreshToken),
    )
  })

  app.post('/login', strictLimit, async (request, reply) => {
    const input = loginSchema.parse(request.body)
    const result = await ctx.services.auth.login(input, {
      ip: request.ip,
      userAgent: request.headers['user-agent'] ?? null,
    })
    session.setSessionCookies(reply, result.refreshToken, result.refreshExpiresAt)
    return session.buildAuthResponse(request, result.user, result.refreshToken)
  })

  app.post('/refresh', strictLimit, async (request, reply) => {
    const body = refreshSchema.parse(request.body ?? {})
    const token = session.readRefreshToken(request, body.refreshToken)
    if (!token) throw unauthorized('No refresh token supplied', 'REFRESH_MISSING')

    const result = await ctx.services.auth.rotate(token, {
      ip: request.ip,
      userAgent: request.headers['user-agent'] ?? null,
    })
    session.setSessionCookies(reply, result.refreshToken, result.refreshExpiresAt)
    return session.buildAuthResponse(request, result.user, result.refreshToken)
  })

  app.post('/logout', async (request, reply) => {
    const body = refreshSchema.parse(request.body ?? {})
    await ctx.services.auth.revoke(session.readRefreshToken(request, body.refreshToken))
    session.clearSessionCookies(reply)
    return { success: true }
  })

  app.post('/logout-all', { preHandler: app.authenticate }, async (request, reply) => {
    await ctx.services.auth.revokeAll(request.auth!.userId)
    session.clearSessionCookies(reply)
    return { success: true }
  })

  app.get('/me', { preHandler: app.authenticate }, async (request) => {
    const user = await ctx.services.auth.findById(request.auth!.userId)
    if (!user) throw unauthorized()
    const isPremium = await ctx.services.subscriptions.isPremium(user.id)
    return {
      user: ctx.services.auth.toDto({ ...user, plan: isPremium ? 'PREMIUM' : 'FREE' }, isPremium),
    }
  })

  app.patch('/me', { preHandler: app.authenticate }, async (request) => {
    const input = updateProfileSchema.parse(request.body)
    const user = await ctx.services.auth.updateProfile(
      request.auth!.userId,
      input.displayName ?? null,
    )
    await app.invalidateIdentity(user.id)
    const isPremium = await ctx.services.subscriptions.isPremium(user.id)
    return { user: ctx.services.auth.toDto(user, isPremium) }
  })

  app.post('/change-password', { preHandler: app.authenticate }, async (request, reply) => {
    const input = changePasswordSchema.parse(request.body)
    await ctx.services.auth.changePassword(
      request.auth!.userId,
      input.currentPassword,
      input.newPassword,
    )
    session.clearSessionCookies(reply)
    return { success: true }
  })

  /* --------------------------------------------------------------- recovery */

  app.post('/forgot-password', strictLimit, async (request) => {
    const input = forgotPasswordSchema.parse(request.body)
    await ctx.services.auth.forgotPassword(input.email)
    // Always the same answer — this endpoint must not reveal account existence.
    return { success: true }
  })

  app.post('/reset-password', strictLimit, async (request) => {
    const input = resetPasswordSchema.parse(request.body)
    await ctx.services.auth.resetPassword(input.token, input.password)
    return { success: true }
  })

  app.post('/verify-email', strictLimit, async (request) => {
    const input = verifyEmailSchema.parse(request.body)
    await ctx.services.auth.verifyEmail(input.token)
    return { success: true }
  })

  app.post('/resend-verification', {
    preHandler: app.authenticate,
    config: { rateLimit: { max: 3, timeWindow: '10 minutes' } },
  }, async (request) => {
    const user = await ctx.services.auth.findById(request.auth!.userId)
    if (!user) throw unauthorized()
    await ctx.services.auth.sendVerificationEmail(user)
    return { success: true }
  })
}

export default authRoutes
