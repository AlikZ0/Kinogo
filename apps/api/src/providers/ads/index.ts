import type { Env } from '@streambox/config/env'
import { GoogleAdsProvider } from './GoogleAdsProvider.js'
import { MockAdProvider } from './MockAdProvider.js'
import type { AdProvider, AdProviderConfig, AdTrackingEvent } from './types.js'

export * from './types.js'
export { MockAdProvider } from './MockAdProvider.js'
export { GoogleAdsProvider } from './GoogleAdsProvider.js'

export function adConfigFromEnv(env: Env): AdProviderConfig {
  return {
    clientId: env.AD_CLIENT_ID,
    apiKey: env.AD_API_KEY,
    tagBaseUrl: env.AD_TAG_BASE_URL,
    skipAfterSeconds: env.adPolicy.SKIP_AFTER_SECONDS,
  }
}

/**
 * Provider registry, keyed by the value stored on each placement (falling back
 * to `AD_PROVIDER`). Adding AdProvider2/AdProvider3 is a one-line change here.
 */
export function createAdProviders(
  env: Env,
  onEvent?: (event: AdTrackingEvent) => void,
): Map<string, AdProvider> {
  const config = adConfigFromEnv(env)
  const registry = new Map<string, AdProvider>()
  registry.set('mock', new MockAdProvider(config, onEvent))
  registry.set('google', new GoogleAdsProvider(config, onEvent))
  return registry
}

export function defaultAdProviderName(env: Env): string {
  return env.AD_PROVIDER
}
