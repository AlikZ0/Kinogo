import { createHmac, timingSafeEqual } from 'node:crypto'
import { badRequest, serviceUnavailable } from '../../lib/errors.js'
import type {
  CheckoutInput,
  CheckoutSessionResult,
  PaymentProvider,
  PaymentProviderConfig,
  PaymentWebhookEvent,
  SessionStatus,
} from './types.js'

const API_BASE = 'https://api.stripe.com/v1'
/** Reject webhooks older than this to prevent replay. */
const WEBHOOK_TOLERANCE_SECONDS = 300

/**
 * Stripe Checkout integration over the REST API (no SDK dependency).
 *
 * Prices are configured as Stripe Price ids (`PAYMENT_PRICE_ID_MONTH` /
 * `PAYMENT_PRICE_ID_YEAR`) so amounts stay owned by Stripe, and the secret key
 * never leaves the server.
 */
export class StripePaymentProvider implements PaymentProvider {
  readonly name = 'stripe'

  constructor(
    private readonly config: PaymentProviderConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    if (!config.apiKey) {
      throw new Error('PAYMENT_PROVIDER=stripe requires PAYMENT_API_KEY')
    }
  }

  async createCheckoutSession(input: CheckoutInput): Promise<CheckoutSessionResult> {
    const priceId = input.interval === 'year' ? this.config.priceIdYear : this.config.priceIdMonth
    if (!priceId) {
      throw badRequest(
        `Stripe price id for the ${input.interval}ly plan is not configured`,
        'PAYMENT_NOT_CONFIGURED',
      )
    }

    const body = new URLSearchParams({
      mode: 'subscription',
      'line_items[0][price]': priceId,
      'line_items[0][quantity]': '1',
      success_url: `${input.successUrl}${input.successUrl.includes('?') ? '&' : '?'}session={CHECKOUT_SESSION_ID}`,
      cancel_url: input.cancelUrl,
      customer_email: input.email,
      client_reference_id: input.userId,
      'metadata[userId]': input.userId,
      'metadata[plan]': input.plan,
    })

    const session = await this.request<{ id: string; url: string }>(
      'POST',
      '/checkout/sessions',
      body,
    )
    return {
      sessionId: session.id,
      checkoutUrl: session.url,
      provider: this.name,
      mock: false,
    }
  }

  async getSessionStatus(sessionId: string): Promise<SessionStatus> {
    const session = await this.request<StripeSession>(
      'GET',
      `/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=subscription`,
    )
    return this.toStatus(session)
  }

  async cancelSubscription(providerSubscriptionId: string): Promise<void> {
    await this.request('DELETE', `/subscriptions/${encodeURIComponent(providerSubscriptionId)}`)
  }

  async verifyWebhook(rawBody: string, signature: string | undefined): Promise<PaymentWebhookEvent> {
    if (!this.config.webhookSecret) throw badRequest('Webhook secret is not configured')
    if (!signature) throw badRequest('Missing Stripe-Signature header')

    const parts = new Map(
      signature.split(',').map((part) => {
        const [key, value] = part.split('=')
        return [key?.trim() ?? '', value?.trim() ?? '']
      }),
    )
    const timestamp = parts.get('t')
    const provided = parts.get('v1')
    if (!timestamp || !provided) throw badRequest('Malformed Stripe-Signature header')

    const age = Math.abs(Date.now() / 1000 - Number(timestamp))
    if (!Number.isFinite(age) || age > WEBHOOK_TOLERANCE_SECONDS) {
      throw badRequest('Webhook timestamp outside tolerance window')
    }

    const expected = createHmac('sha256', this.config.webhookSecret)
      .update(`${timestamp}.${rawBody}`)
      .digest('hex')
    const a = Buffer.from(expected)
    const b = Buffer.from(provided)
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw badRequest('Webhook signature mismatch')
    }

    const event = JSON.parse(rawBody) as { type: string; data: { object: StripeSession } }
    switch (event.type) {
      case 'checkout.session.completed':
      case 'invoice.payment_succeeded': {
        const object = event.data.object
        return {
          type: 'subscription.activated',
          userId: object.metadata?.userId ?? object.client_reference_id ?? null,
          session: this.toStatus(object),
        }
      }
      case 'customer.subscription.deleted': {
        const object = event.data.object as unknown as { id: string }
        return { type: 'subscription.canceled', providerSubscriptionId: object.id }
      }
      default:
        return { type: 'ignored' }
    }
  }

  private toStatus(session: StripeSession): SessionStatus {
    const subscription =
      typeof session.subscription === 'object' && session.subscription !== null
        ? session.subscription
        : null
    const periodEnd = subscription?.current_period_end ?? session.current_period_end ?? null
    const paid =
      session.payment_status === 'paid' ||
      session.status === 'complete' ||
      subscription?.status === 'active'
    return {
      status: paid ? 'paid' : session.status === 'expired' ? 'failed' : 'pending',
      providerCustomerId:
        typeof session.customer === 'string' ? session.customer : (session.customer?.id ?? null),
      providerSubscriptionId:
        typeof session.subscription === 'string' ? session.subscription : (subscription?.id ?? null),
      currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000) : null,
      plan: session.metadata?.plan === 'FREE' ? 'FREE' : 'PREMIUM',
    }
  }

  private async request<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: URLSearchParams,
  ): Promise<T> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 10_000)
    try {
      const response = await this.fetchImpl(`${API_BASE}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${this.config.apiKey}`,
          ...(body ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
        },
        body: body?.toString(),
        signal: controller.signal,
      })
      const payload = (await response.json()) as T & { error?: { message?: string } }
      if (!response.ok) {
        throw serviceUnavailable(
          'Payment provider',
          payload.error?.message ?? `stripe returned ${response.status}`,
        )
      }
      return payload
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw serviceUnavailable('Payment provider', 'request timed out')
      }
      throw error
    } finally {
      clearTimeout(timer)
    }
  }
}

interface StripeSession {
  id: string
  status?: string
  payment_status?: string
  client_reference_id?: string | null
  current_period_end?: number | null
  customer?: string | { id: string } | null
  subscription?:
    | string
    | { id: string; status?: string; current_period_end?: number | null }
    | null
  metadata?: { userId?: string; plan?: string }
}
