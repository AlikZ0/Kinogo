import type { AdCreative, AdEventType, AdSlotResponse } from '@streambox/types'

/**
 * Ad delivery client.
 *
 * Every decision (premium exemption, frequency capping, consent) is made by
 * the API — this composable only requests a slot and reports the funnel. If
 * advertising consent is missing it does not even ask, so no third-party SDK
 * can be pulled in by accident.
 */
export function useAds() {
  const api = useApi()
  const consent = useConsentStore()
  const auth = useAuthStore()
  const analytics = useAnalytics()

  /** Requests a creative for a placement slug; `null` means render nothing. */
  async function requestAd(
    placement: string,
    context: { movieId?: string; positionSeconds?: number } = {},
  ): Promise<AdSlotResponse> {
    // Premium is ad-free and consent is required before contacting a network.
    if (auth.isPremium) return { ad: null, reason: 'premium' }
    if (consent.required && !consent.advertising) return { ad: null, reason: 'no_consent' }

    try {
      return await api<AdSlotResponse>(`/ads/${encodeURIComponent(placement)}`, {
        query: {
          ...(context.movieId ? { movieId: context.movieId } : {}),
          ...(context.positionSeconds !== undefined
            ? { positionSeconds: Math.floor(context.positionSeconds) }
            : {}),
        },
      })
    } catch {
      return { ad: null, reason: 'no_fill' }
    }
  }

  /** Reports one funnel event; failures are swallowed by design. */
  async function trackAdEvent(
    creative: Pick<AdCreative, 'adId' | 'placementId'>,
    eventType: AdEventType,
    context: { movieId?: string | null; positionSeconds?: number | null; errorCode?: string } = {},
  ): Promise<void> {
    try {
      await api('/ads/events', {
        method: 'POST',
        body: {
          adId: creative.adId,
          placementId: creative.placementId,
          eventType,
          movieId: context.movieId ?? null,
          positionSeconds:
            context.positionSeconds === undefined || context.positionSeconds === null
              ? null
              : Math.floor(context.positionSeconds),
          errorCode: context.errorCode ?? null,
        },
      })
    } catch {
      return
    }

    // Mirror the two revenue events into first-party analytics as well.
    if (eventType === 'AD_IMPRESSION') {
      analytics.track('ad_impression', {
        movieId: context.movieId ?? null,
        props: { placementId: creative.placementId },
      })
    }
    if (eventType === 'AD_CLICK') {
      analytics.track('ad_click', {
        movieId: context.movieId ?? null,
        props: { placementId: creative.placementId },
      })
    }
  }

  return { requestAd, trackAdEvent }
}
