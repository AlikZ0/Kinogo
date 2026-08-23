import type { SubscriptionPlan } from '@streambox/types'

export interface CheckoutInput {
  userId: string
  email: string
  plan: SubscriptionPlan
  interval: 'month' | 'year'
  priceCents: number
  currency: string
  successUrl: string
  cancelUrl: string
}

export interface CheckoutSessionResult {
  sessionId: string
  checkoutUrl: string
  provider: string
  /** True when the session can be settled locally (development only). */
  mock: boolean
}

export interface SessionStatus {
  status: 'paid' | 'pending' | 'failed'
  providerCustomerId: string | null
  providerSubscriptionId: string | null
  /** End of the paid period; the SubscriptionService stores it as `expiresAt`. */
  currentPeriodEnd: Date | null
  plan: SubscriptionPlan
}

export type PaymentWebhookEvent =
  | { type: 'subscription.activated'; userId: string | null; session: SessionStatus }
  | { type: 'subscription.canceled'; providerSubscriptionId: string }
  | { type: 'ignored' }

/**
 * Payment gateway contract. `SubscriptionService` is written entirely against
 * this interface, so switching Stripe for another PSP touches no domain logic.
 */
export interface PaymentProvider {
  readonly name: string
  createCheckoutSession(input: CheckoutInput): Promise<CheckoutSessionResult>
  getSessionStatus(sessionId: string): Promise<SessionStatus>
  cancelSubscription(providerSubscriptionId: string): Promise<void>
  /** Returns `{ type: 'ignored' }` for events we do not act on. */
  verifyWebhook(rawBody: string, signature: string | undefined): Promise<PaymentWebhookEvent>
}

export interface PaymentProviderConfig {
  apiKey: string
  webhookSecret: string
  successUrl: string
  cancelUrl: string
  priceIdMonth: string
  priceIdYear: string
  webUrl: string
}
