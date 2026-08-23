import type { AdCreative } from '@streambox/types'
import { randomToken } from '../../lib/crypto.js'
import type { AdProvider, AdProviderConfig, AdRequestContext, AdTrackingEvent } from './types.js'

/**
 * Google advertising integration.
 *
 * Display placements return a *slot descriptor*; the browser renders them with
 * the official Google Publisher Tag / AdSense SDK, which is only loaded after
 * advertising consent (see the web app's `useAds` composable). Video placements
 * return a VAST tag URL for the Google IMA SDK.
 *
 * StreamBox never posts user identifiers to Google itself — the SDK owns that
 * exchange — and when advertising consent is missing we request
 * non-personalised ads (`npa=1`) or serve nothing at all.
 */
export class GoogleAdsProvider implements AdProvider {
  readonly name = 'google'

  constructor(
    private readonly config: AdProviderConfig,
    private readonly onEvent?: (event: AdTrackingEvent) => void,
  ) {}

  async getAd(context: AdRequestContext): Promise<AdCreative | null> {
    const clientId = str(context.placement.config.clientId) || this.config.clientId
    if (!clientId) return null

    const adId = `gg_${randomToken(8)}`
    const nonPersonalised = !context.consent.advertising

    if (context.placement.type === 'BANNER' || context.placement.type === 'NATIVE') {
      const slot = str(context.placement.config.slotId)
      if (!slot) return null
      return {
        adId,
        placementId: context.placement.id,
        type: context.placement.type,
        provider: this.name,
        title: str(context.placement.config.label) || 'Sponsored',
        clickUrl: null,
        imageUrl: null,
        width: context.mobile ? 320 : num(context.placement.config.width) ?? 970,
        height: context.mobile ? 100 : num(context.placement.config.height) ?? 90,
        meta: {
          // Everything here is public information the SDK needs client-side.
          sdk: 'gpt',
          clientId,
          slotId: slot,
          adUnitPath: str(context.placement.config.adUnitPath) || null,
          nonPersonalised,
          sizes: str(context.placement.config.sizes) || null,
        },
      }
    }

    const vastTagUrl = this.buildVastTag(context, nonPersonalised)
    if (!vastTagUrl) return null

    return {
      adId,
      placementId: context.placement.id,
      type: context.placement.type,
      provider: this.name,
      title: 'Sponsored',
      clickUrl: null,
      vastTagUrl,
      mediaUrl: null,
      durationSeconds: num(context.placement.config.maxDurationSeconds) ?? 30,
      skipAfterSeconds: num(context.placement.config.skipAfterSeconds) ?? this.config.skipAfterSeconds,
      meta: { sdk: 'ima', nonPersonalised },
    }
  }

  /**
   * Builds a Google Ad Manager VAST request. `iu` (inventory unit) and the
   * creative sizes come from the placement config so the whole targeting setup
   * is editable in the admin panel.
   */
  private buildVastTag(context: AdRequestContext, nonPersonalised: boolean): string | null {
    const adUnitPath = str(context.placement.config.adUnitPath)
    if (!adUnitPath) return null
    const base = this.config.tagBaseUrl || 'https://pubads.g.doubleclick.net/gampad/ads'
    const params = new URLSearchParams({
      iu: adUnitPath,
      sz: str(context.placement.config.videoSize) || '640x480',
      impl: 's',
      gdfp_req: '1',
      env: 'vp',
      output: 'vast',
      unviewed_position_start: '1',
      // Cache buster; no user identifier is involved.
      correlator: String(Date.now()),
      vpos:
        context.placement.type === 'PREROLL'
          ? 'preroll'
          : context.placement.type === 'MIDROLL'
            ? 'midroll'
            : 'postroll',
    })
    if (nonPersonalised) params.set('npa', '1')
    const description = str(context.placement.config.descriptionUrl)
    if (description) params.set('description_url', description)
    return `${base}?${params.toString()}`
  }

  /*
   * The IMA/GPT SDKs report to Google directly. These hooks exist so our own
   * first-party funnel stays complete; AdService persists them regardless.
   */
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

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
