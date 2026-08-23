import type { Env } from '@streambox/config/env'
import { CloudVideoProvider } from './CloudVideoProvider.js'
import { MockVideoProvider } from './MockVideoProvider.js'
import type { VideoProvider, VideoProviderConfig } from './types.js'

export * from './types.js'
export { MockVideoProvider } from './MockVideoProvider.js'
export { CloudVideoProvider } from './CloudVideoProvider.js'
export { QUALITY_ORDER, qualityRank, selectAsset, signCdnUrl } from './shared.js'

export function videoConfigFromEnv(env: Env): VideoProviderConfig {
  return {
    cdnBaseUrl: env.VIDEO_CDN_BASE_URL,
    signingKey: env.VIDEO_SIGNING_KEY,
    urlTtlSeconds: env.VIDEO_URL_TTL_SECONDS,
    apiBaseUrl: env.VIDEO_API_BASE_URL,
    apiKey: env.VIDEO_API_KEY,
  }
}

/** Registry — add a new backend here and select it with `VIDEO_PROVIDER`. */
export function createVideoProvider(env: Env): VideoProvider {
  const config = videoConfigFromEnv(env)
  switch (env.VIDEO_PROVIDER) {
    case 'cloud':
      return new CloudVideoProvider(config)
    case 'mock':
    default:
      return new MockVideoProvider(config)
  }
}
