import type { Redis } from 'ioredis'
import type { Env } from '@streambox/config/env'
import { MockPaymentProvider } from './MockPaymentProvider.js'
import { StripePaymentProvider } from './StripePaymentProvider.js'
import type { PaymentProvider, PaymentProviderConfig } from './types.js'

export * from './types.js'
export { MockPaymentProvider } from './MockPaymentProvider.js'
export { StripePaymentProvider } from './StripePaymentProvider.js'

export function paymentConfigFromEnv(env: Env): PaymentProviderConfig {
  return {
    apiKey: env.PAYMENT_API_KEY,
    webhookSecret: env.PAYMENT_WEBHOOK_SECRET,
    successUrl: env.PAYMENT_SUCCESS_URL,
    cancelUrl: env.PAYMENT_CANCEL_URL,
    priceIdMonth: env.PAYMENT_PRICE_ID_MONTH,
    priceIdYear: env.PAYMENT_PRICE_ID_YEAR,
    webUrl: env.WEB_URL,
  }
}

/** Registry — select with `PAYMENT_PROVIDER`. */
export function createPaymentProvider(env: Env, redis?: Redis): PaymentProvider {
  const config = paymentConfigFromEnv(env)
  switch (env.PAYMENT_PROVIDER) {
    case 'stripe':
      return new StripePaymentProvider(config)
    case 'mock':
    default:
      return new MockPaymentProvider(config, redis)
  }
}
