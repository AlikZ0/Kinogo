import type { PrismaClient, User } from '@prisma/client'
import type { Env } from '@streambox/config/env'
import { PLANS, planByName } from '@streambox/config'
import type { CheckoutSession, PlanDto, SubscriptionDto } from '@streambox/types'
import type { CheckoutInput } from '@streambox/validation'
import { badRequest, notFound } from '../lib/errors.js'
import type { PaymentProvider } from '../providers/payment/index.js'
import type { AuditService } from './AuditService.js'

/**
 * Owns the plan lifecycle and keeps `User.plan` in sync so the playback path
 * can check entitlement without a join.
 *
 * The service talks only to `PaymentProvider`; no PSP-specific concept leaks in.
 */
export class SubscriptionService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly payment: PaymentProvider,
    private readonly env: Env,
    private readonly audit: AuditService,
  ) {}

  plans(): PlanDto[] {
    return PLANS
  }

  async current(userId: string): Promise<SubscriptionDto> {
    const subscription = await this.prisma.subscription.findFirst({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }],
    })

    if (!subscription) {
      return {
        plan: 'FREE',
        status: 'ACTIVE',
        startedAt: null,
        expiresAt: null,
        cancelAtPeriodEnd: false,
        provider: null,
      }
    }

    // Lazily expire a lapsed subscription on read.
    if (
      subscription.status === 'ACTIVE' &&
      subscription.expiresAt &&
      subscription.expiresAt.getTime() < Date.now()
    ) {
      await this.expire(subscription.id, userId)
      return {
        plan: 'FREE',
        status: 'EXPIRED',
        startedAt: subscription.startedAt?.toISOString() ?? null,
        expiresAt: subscription.expiresAt.toISOString(),
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        provider: subscription.provider,
      }
    }

    return {
      plan: subscription.status === 'ACTIVE' ? subscription.plan : 'FREE',
      status: subscription.status,
      startedAt: subscription.startedAt?.toISOString() ?? null,
      expiresAt: subscription.expiresAt?.toISOString() ?? null,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      provider: subscription.provider,
    }
  }

  /** True when the account may stream Premium renditions right now. */
  async isPremium(userId: string): Promise<boolean> {
    const subscription = await this.prisma.subscription.findFirst({
      where: {
        userId,
        plan: 'PREMIUM',
        status: 'ACTIVE',
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      select: { id: true },
    })
    return Boolean(subscription)
  }

  async checkout(user: User, input: CheckoutInput): Promise<CheckoutSession> {
    if (input.plan === 'FREE') {
      throw badRequest('The free plan does not require checkout', 'PLAN_NOT_PURCHASABLE')
    }
    const plan = planByName(input.plan)
    const priceCents =
      input.interval === 'year' ? Math.round(plan.priceCents * 12 * 0.83) : plan.priceCents

    const session = await this.payment.createCheckoutSession({
      userId: user.id,
      email: user.email,
      plan: input.plan,
      interval: input.interval,
      priceCents,
      currency: plan.currency,
      successUrl: input.successUrl ?? this.env.PAYMENT_SUCCESS_URL,
      cancelUrl: input.cancelUrl ?? this.env.PAYMENT_CANCEL_URL,
    })

    await this.prisma.subscription.create({
      data: {
        userId: user.id,
        plan: input.plan,
        status: 'PENDING',
        provider: session.provider,
        priceCents,
        currency: plan.currency,
      },
    })

    this.audit.record({
      actorId: user.id,
      action: 'subscription.checkout_started',
      entity: 'Subscription',
      entityId: session.sessionId,
      meta: { plan: input.plan, interval: input.interval, provider: session.provider },
    })

    return {
      sessionId: session.sessionId,
      checkoutUrl: session.checkoutUrl,
      provider: session.provider,
      mock: session.mock,
    }
  }

  /**
   * Confirms a checkout session with the provider and activates the plan.
   * Safe to call more than once — the result is idempotent.
   */
  async activate(userId: string, sessionId: string): Promise<SubscriptionDto> {
    const status = await this.payment.getSessionStatus(sessionId)
    if (status.status !== 'paid') {
      throw badRequest('Payment has not completed yet', 'PAYMENT_PENDING')
    }

    const pending = await this.prisma.subscription.findFirst({
      where: { userId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    })

    const expiresAt =
      status.currentPeriodEnd ?? new Date(Date.now() + 30 * 86_400_000)

    const subscription = pending
      ? await this.prisma.subscription.update({
          where: { id: pending.id },
          data: {
            status: 'ACTIVE',
            plan: status.plan,
            startedAt: new Date(),
            expiresAt,
            providerCustomerId: status.providerCustomerId,
            providerSubscriptionId: status.providerSubscriptionId,
          },
        })
      : await this.prisma.subscription.create({
          data: {
            userId,
            plan: status.plan,
            status: 'ACTIVE',
            startedAt: new Date(),
            expiresAt,
            provider: this.payment.name,
            providerCustomerId: status.providerCustomerId,
            providerSubscriptionId: status.providerSubscriptionId,
          },
        })

    // Any older active subscription is superseded.
    await this.prisma.subscription.updateMany({
      where: { userId, status: 'ACTIVE', id: { not: subscription.id } },
      data: { status: 'CANCELED' },
    })
    await this.prisma.user.update({ where: { id: userId }, data: { plan: status.plan } })

    this.audit.record({
      actorId: userId,
      action: 'subscription.activated',
      entity: 'Subscription',
      entityId: subscription.id,
      meta: { plan: status.plan, provider: subscription.provider },
    })

    return {
      plan: subscription.plan,
      status: subscription.status,
      startedAt: subscription.startedAt?.toISOString() ?? null,
      expiresAt: subscription.expiresAt?.toISOString() ?? null,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      provider: subscription.provider,
    }
  }

  /** Cancels at period end — the viewer keeps access until `expiresAt`. */
  async cancel(userId: string): Promise<SubscriptionDto> {
    const subscription = await this.prisma.subscription.findFirst({
      where: { userId, status: 'ACTIVE' },
      orderBy: { createdAt: 'desc' },
    })
    if (!subscription) throw notFound('Active subscription')

    if (subscription.providerSubscriptionId) {
      try {
        await this.payment.cancelSubscription(subscription.providerSubscriptionId)
      } catch {
        // Provider already cancelled it, or is unreachable: our own state still
        // reflects the user's request and the expiry job will reconcile.
      }
    }

    const updated = await this.prisma.subscription.update({
      where: { id: subscription.id },
      data: { cancelAtPeriodEnd: true },
    })

    this.audit.record({
      actorId: userId,
      action: 'subscription.canceled',
      entity: 'Subscription',
      entityId: subscription.id,
    })

    return {
      plan: updated.plan,
      status: updated.status,
      startedAt: updated.startedAt?.toISOString() ?? null,
      expiresAt: updated.expiresAt?.toISOString() ?? null,
      cancelAtPeriodEnd: updated.cancelAtPeriodEnd,
      provider: updated.provider,
    }
  }

  async handleWebhook(rawBody: string, signature: string | undefined): Promise<{ handled: boolean }> {
    const event = await this.payment.verifyWebhook(rawBody, signature)
    switch (event.type) {
      case 'subscription.activated': {
        if (!event.userId) return { handled: false }
        await this.prisma.subscription.updateMany({
          where: { userId: event.userId, status: { in: ['PENDING', 'ACTIVE'] } },
          data: {
            status: 'ACTIVE',
            plan: event.session.plan,
            startedAt: new Date(),
            expiresAt: event.session.currentPeriodEnd,
            providerSubscriptionId: event.session.providerSubscriptionId,
            providerCustomerId: event.session.providerCustomerId,
          },
        })
        await this.prisma.user.update({
          where: { id: event.userId },
          data: { plan: event.session.plan },
        })
        return { handled: true }
      }
      case 'subscription.canceled': {
        const subscription = await this.prisma.subscription.findFirst({
          where: { providerSubscriptionId: event.providerSubscriptionId },
        })
        if (!subscription) return { handled: false }
        await this.expire(subscription.id, subscription.userId)
        return { handled: true }
      }
      default:
        return { handled: false }
    }
  }

  /** Batch job: downgrade every subscription whose paid period has ended. */
  async expireDue(): Promise<number> {
    const due = await this.prisma.subscription.findMany({
      where: { status: 'ACTIVE', expiresAt: { lt: new Date() } },
      select: { id: true, userId: true },
    })
    for (const subscription of due) {
      await this.expire(subscription.id, subscription.userId)
    }
    return due.length
  }

  private async expire(subscriptionId: string, userId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.subscription.update({
        where: { id: subscriptionId },
        data: { status: 'EXPIRED' },
      }),
      this.prisma.user.update({ where: { id: userId }, data: { plan: 'FREE' } }),
    ])
  }
}
