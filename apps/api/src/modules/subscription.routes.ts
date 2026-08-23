import type { FastifyPluginAsync } from 'fastify'
import { activateSchema, checkoutSchema } from '@streambox/validation'
import { unauthorized } from '../lib/errors.js'

/**
 * `/subscription/*`
 *
 * Plan catalogue, checkout, activation and cancellation. Every call goes
 * through SubscriptionService, which talks only to the PaymentProvider
 * interface — no PSP-specific logic reaches this layer.
 */
const subscriptionRoutes: FastifyPluginAsync = async (app) => {
  const ctx = app.ctx

  app.get('/plans', async () => ({ items: ctx.services.subscriptions.plans() }))

  app.get('/', { preHandler: app.authenticate }, async (request) => ({
    subscription: await ctx.services.subscriptions.current(request.auth!.userId),
    plans: ctx.services.subscriptions.plans(),
  }))

  app.post('/checkout', { preHandler: app.authenticate }, async (request) => {
    const input = checkoutSchema.parse(request.body ?? {})
    const user = await ctx.services.auth.findById(request.auth!.userId)
    if (!user) throw unauthorized()
    return { session: await ctx.services.subscriptions.checkout(user, input) }
  })

  /** Confirms a completed checkout session and switches the plan on. */
  app.post('/activate', { preHandler: app.authenticate }, async (request) => {
    const input = activateSchema.parse(request.body)
    const subscription = await ctx.services.subscriptions.activate(
      request.auth!.userId,
      input.sessionId,
    )
    await app.invalidateIdentity(request.auth!.userId)
    await ctx.services.analytics.track(
      {
        type: 'subscription_start',
        userId: request.auth!.userId,
        sessionHash: request.sessionHash,
        props: { plan: subscription.plan },
      },
      { consent: request.consent },
    )
    return { subscription }
  })

  app.post('/cancel', { preHandler: app.authenticate }, async (request) => {
    const subscription = await ctx.services.subscriptions.cancel(request.auth!.userId)
    await app.invalidateIdentity(request.auth!.userId)
    return { subscription }
  })

  /**
   * Payment webhook. The raw body is required for signature verification, so
   * this route opts out of JSON parsing.
   */
  app.post('/webhook', {
    config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const raw = request.rawBody ?? JSON.stringify(request.body ?? {})
    const signature =
      (request.headers['stripe-signature'] as string | undefined) ??
      (request.headers['x-webhook-signature'] as string | undefined)
    const result = await ctx.services.subscriptions.handleWebhook(raw, signature)
    return reply.status(200).send(result)
  })
}

export default subscriptionRoutes
