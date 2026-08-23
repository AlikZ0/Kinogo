import type { AdCreative, AdEventType, AdType, SubscriptionPlan } from '@streambox/types'

export interface AdPlacementContext {
  id: string
  name: string
  slug: string
  type: AdType
  provider: string
  enabled: boolean
  config: Record<string, unknown>
}

export interface AdRequestContext {
  placement: AdPlacementContext
  plan: SubscriptionPlan
  userId?: string | null
  movieId?: string | null
  /** Pseudonymous session key — never a raw device or user identifier. */
  sessionHash?: string | null
  positionSeconds?: number | null
  /** Resolved consent for this visitor. */
  consent: { analytics: boolean; advertising: boolean }
  locale?: string
  /** True when playback is happening on a touch device (affects creative size). */
  mobile?: boolean
}

export interface AdTrackingEvent {
  adId: string
  placementId: string
  eventType: AdEventType
  movieId?: string | null
  positionSeconds?: number | null
  sessionHash?: string | null
  userId?: string | null
  errorCode?: string | null
}

/**
 * Every ad network is reached through this interface.
 *
 * Business logic (frequency capping, consent gating, premium exemption) lives
 * in AdService — providers only translate to and from their network.
 */
export interface AdProvider {
  readonly name: string
  getAd(context: AdRequestContext): Promise<AdCreative | null>
  trackImpression(event: AdTrackingEvent): Promise<void>
  trackClick(event: AdTrackingEvent): Promise<void>
  trackStart(event: AdTrackingEvent): Promise<void>
  trackComplete(event: AdTrackingEvent): Promise<void>
  trackSkip(event: AdTrackingEvent): Promise<void>
}

export interface AdProviderConfig {
  clientId: string
  apiKey: string
  tagBaseUrl: string
  /** Default skip offset from the frequency policy. */
  skipAfterSeconds: number | null
}
