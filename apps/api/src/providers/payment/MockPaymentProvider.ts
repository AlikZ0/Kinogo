import type { Redis } from 'ioredis'
import { randomToken } from '../../lib/crypto.js'
import { badRequest } from '../../lib/errors.js'
import type {
  CheckoutInput,
  CheckoutSessionResult,
  PaymentProvider,
  PaymentProviderConfig,
  PaymentWebhookEvent,
  SessionStatus,
} from './types.js'

const SESSION_TTL_SECONDS = 1800

/**
 * Development payment provider.
 *
 * `createCheckoutSession` stores a pending session in Redis and returns a URL
 * on our own frontend, which immediately confirms it — this exercises the full
 * subscribe → activate → renew flow without any real payment network.
 */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock'
  /** Fallback store so the mock still works with Redis switched off. */
  private readonly memory = new Map<string, { payload: string; expiresAt: number }>()

  constructor(
    private readonly config: PaymentProviderConfig,
    private readonly redis?: Redis,
  ) {}

  async createCheckoutSession(input: CheckoutInput): Promise<CheckoutSessionResult> {
    const sessionId = `mock_cs_${randomToken(12)}`
    const periodEnd = new Date(
      Date.now() + (input.interval === 'year' ? 365 : 30) * 24 * 3600 * 1000,
    )
    await this.write(
      sessionId,
      JSON.stringify({
        userId: input.userId,
        plan: input.plan,
        interval: input.interval,
        currentPeriodEnd: periodEnd.toISOString(),
      }),
    )

    const url = new URL('/premium/checkout', this.config.webUrl)
    url.searchParams.set('session', sessionId)
    url.searchParams.set('plan', input.plan)
    url.searchParams.set('interval', input.interval)
    url.searchParams.set('amount', String(input.priceCents))

    return { sessionId, checkoutUrl: url.toString(), provider: this.name, mock: true }
  }

  async getSessionStatus(sessionId: string): Promise<SessionStatus> {
    const raw = await this.read(sessionId)
    if (!raw) throw badRequest('Checkout session expired or unknown', 'CHECKOUT_SESSION_INVALID')
    const parsed = JSON.parse(raw) as {
      userId: string
      plan: 'FREE' | 'PREMIUM'
      currentPeriodEnd: string
    }
    return {
      status: 'paid',
      providerCustomerId: `mock_cus_${parsed.userId.slice(0, 12)}`,
      providerSubscriptionId: `mock_sub_${sessionId.slice(-12)}`,
      currentPeriodEnd: new Date(parsed.currentPeriodEnd),
      plan: parsed.plan,
    }
  }

  async cancelSubscription(): Promise<void> {
    // Nothing to call — cancellation state lives in our own database.
  }

  async verifyWebhook(): Promise<PaymentWebhookEvent> {
    return { type: 'ignored' }
  }

  private async write(sessionId: string, payload: string): Promise<void> {
    const key = `payment:mock:${sessionId}`
    try {
      if (this.redis) {
        await this.redis.set(key, payload, 'EX', SESSION_TTL_SECONDS)
        return
      }
    } catch {
      // fall through to the in-memory store
    }
    this.memory.set(key, { payload, expiresAt: Date.now() + SESSION_TTL_SECONDS * 1000 })
  }

  private async read(sessionId: string): Promise<string | null> {
    const key = `payment:mock:${sessionId}`
    try {
      if (this.redis) {
        const value = await this.redis.get(key)
        if (value) return value
      }
    } catch {
      // fall through to the in-memory store
    }
    const entry = this.memory.get(key)
    if (!entry) return null
    if (entry.expiresAt < Date.now()) {
      this.memory.delete(key)
      return null
    }
    return entry.payload
  }
}
