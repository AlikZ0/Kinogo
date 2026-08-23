import type { AdCreative } from '@streambox/types'
import { randomToken, stableUnit } from '../../lib/crypto.js'
import type { AdProvider, AdProviderConfig, AdRequestContext, AdTrackingEvent } from './types.js'

/**
 * House-ads provider used in development and as the no-fill fallback in
 * production. Creatives are first-party: they promote Premium and never call
 * a third-party network, so they are safe to serve without ad consent.
 */
export class MockAdProvider implements AdProvider {
  readonly name = 'mock'

  constructor(
    private readonly config: AdProviderConfig,
    private readonly onEvent?: (event: AdTrackingEvent) => void,
  ) {}

  async getAd(context: AdRequestContext): Promise<AdCreative | null> {
    const adId = `mock_${randomToken(8)}`
    const seed = `${context.placement.slug}:${context.movieId ?? 'none'}`
    const variant = Math.floor(stableUnit(seed) * HOUSE_BANNERS.length)

    switch (context.placement.type) {
      case 'BANNER': {
        const creative = HOUSE_BANNERS[variant % HOUSE_BANNERS.length]!
        return {
          adId,
          placementId: context.placement.id,
          type: 'BANNER',
          provider: this.name,
          title: creative.title,
          clickUrl: creative.clickUrl,
          imageUrl: null,
          width: context.mobile ? 320 : 970,
          height: context.mobile ? 100 : 90,
          meta: { body: creative.body, cta: creative.cta, house: true },
        }
      }
      case 'NATIVE': {
        const creative = HOUSE_NATIVE[variant % HOUSE_NATIVE.length]!
        return {
          adId,
          placementId: context.placement.id,
          type: 'NATIVE',
          provider: this.name,
          title: creative.title,
          clickUrl: creative.clickUrl,
          imageUrl: null,
          meta: { body: creative.body, cta: creative.cta, house: true },
        }
      }
      case 'PREROLL':
      case 'MIDROLL':
      case 'POSTROLL': {
        const creative = HOUSE_VIDEO[variant % HOUSE_VIDEO.length]!
        return {
          adId,
          placementId: context.placement.id,
          type: context.placement.type,
          provider: this.name,
          title: creative.title,
          clickUrl: creative.clickUrl,
          mediaUrl: creative.mediaUrl,
          vastTagUrl: null,
          durationSeconds: creative.durationSeconds,
          skipAfterSeconds: this.config.skipAfterSeconds,
          meta: { body: creative.body, house: true },
        }
      }
      default:
        return null
    }
  }

  async trackImpression(event: AdTrackingEvent) {
    this.onEvent?.(event)
  }
  async trackClick(event: AdTrackingEvent) {
    this.onEvent?.(event)
  }
  async trackStart(event: AdTrackingEvent) {
    this.onEvent?.(event)
  }
  async trackComplete(event: AdTrackingEvent) {
    this.onEvent?.(event)
  }
  async trackSkip(event: AdTrackingEvent) {
    this.onEvent?.(event)
  }
}

const HOUSE_BANNERS = [
  {
    title: 'Watch without interruptions',
    body: 'StreamBox Premium removes every ad and unlocks Full HD.',
    cta: 'See plans',
    clickUrl: '/premium',
  },
  {
    title: 'New in the catalogue',
    body: 'Fresh open-licence releases added every week.',
    cta: 'Browse',
    clickUrl: '/movies?sort=newest',
  },
]

const HOUSE_NATIVE = [
  {
    title: 'Build your watchlist',
    body: 'Save titles to Favourites and pick up where you left off on any device.',
    cta: 'Create an account',
    clickUrl: '/register',
  },
  {
    title: 'Upgrade to 1080p',
    body: 'Premium unlocks the highest rendition and ad-free playback.',
    cta: 'Go Premium',
    clickUrl: '/premium',
  },
]

/**
 * Video house ads point at short, openly licensed clips so development needs
 * no third-party ad server. Replace with your own creatives in production.
 */
const HOUSE_VIDEO = [
  {
    title: 'StreamBox Premium — ad-free',
    body: 'Upgrade for uninterrupted playback.',
    mediaUrl:
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4',
    durationSeconds: 15,
    clickUrl: '/premium',
  },
  {
    title: 'StreamBox — Full HD on every device',
    body: 'Premium unlocks 1080p.',
    mediaUrl:
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
    durationSeconds: 15,
    clickUrl: '/premium',
  },
]
