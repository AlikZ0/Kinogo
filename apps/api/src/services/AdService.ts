import type { Prisma, PrismaClient } from '@prisma/client'
import type { Env } from '@streambox/config/env'
import { DEFAULT_AD_POLICY, type AdFrequencyPolicy } from '@streambox/config'
import type {
  AdBreak,
  AdCreative,
  AdPlacementDto,
  AdSlotResponse,
  AdType,
  SubscriptionPlan,
} from '@streambox/types'
import type { AdEventBody } from '@streambox/validation'
import { Cache } from '../lib/cache.js'
import { notFound } from '../lib/errors.js'
import type { AdProvider, AdRequestContext, AdTrackingEvent } from '../providers/ads/index.js'

/** A "session" for pre-roll capping purposes. */
const SESSION_WINDOW_SECONDS = 12 * 3600
const HOUR_SECONDS = 3600

export interface AdViewer {
  userId: string | null
  plan: SubscriptionPlan
  sessionHash: string | null
  consent: { analytics: boolean; advertising: boolean }
  mobile?: boolean
}

/**
 * Owns *all* advertising business rules:
 *
 *  - Premium accounts are exempt (`PREMIUM_USER_ADS_ENABLED`).
 *  - Nothing is requested from a third-party network without advertising
 *    consent when consent is required by configuration.
 *  - Frequency caps (per session, per hour, cooldown) are enforced before a
 *    provider is ever called, so no impression is wasted.
 *
 * Providers only translate to their network — swapping them changes nothing here.
 */
export class AdService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly cache: Cache,
    private readonly providers: Map<string, AdProvider>,
    private readonly env: Env,
    private readonly defaultProvider: string,
  ) {}

  get policy(): AdFrequencyPolicy {
    return this.env.adPolicy
  }

  /* ----------------------------------------------------------- ad delivery */

  async getSlot(placementSlug: string, viewer: AdViewer, context: {
    movieId?: string | null
    positionSeconds?: number | null
  } = {}): Promise<AdSlotResponse> {
    const placement = await this.findPlacement(placementSlug)
    if (!placement) return { ad: null, reason: 'unknown_placement' }
    if (!placement.enabled) return { ad: null, reason: 'disabled' }

    const policy = this.mergePolicy(placement.config)
    const gate = this.checkEligibility(placement.type, viewer, policy)
    if (gate) return { ad: null, reason: gate }

    const cap = await this.checkFrequency(placement.type, viewer, policy)
    if (cap) return { ad: null, reason: cap }

    const providerName = placement.provider || this.defaultProvider
    const provider = this.providers.get(providerName) ?? this.providers.get('mock')
    if (!provider) return { ad: null, reason: 'no_fill' }

    const request: AdRequestContext = {
      placement,
      plan: viewer.plan,
      userId: viewer.consent.advertising ? viewer.userId : null,
      movieId: context.movieId ?? null,
      sessionHash: viewer.sessionHash,
      positionSeconds: context.positionSeconds ?? null,
      consent: viewer.consent,
      mobile: viewer.mobile,
    }

    await this.record(
      {
        adId: `req_${placement.id}`,
        placementId: placement.id,
        eventType: 'AD_REQUEST',
        movieId: context.movieId ?? null,
        sessionHash: viewer.sessionHash,
        userId: viewer.userId,
      },
      viewer,
      providerName,
    )

    let creative: AdCreative | null = null
    try {
      creative = await provider.getAd(request)
    } catch (error) {
      await this.record(
        {
          adId: `err_${placement.id}`,
          placementId: placement.id,
          eventType: 'AD_ERROR',
          movieId: context.movieId ?? null,
          sessionHash: viewer.sessionHash,
          userId: viewer.userId,
          errorCode: error instanceof Error ? error.name : 'provider_error',
        },
        viewer,
        providerName,
      )
      creative = null
    }

    // House ads backfill a network no-fill so the slot is never blank.
    if (!creative && providerName !== 'mock') {
      creative = (await this.providers.get('mock')?.getAd(request)) ?? null
    }
    if (!creative) return { ad: null, reason: 'no_fill' }

    await this.consumeFrequency(placement.type, viewer, policy)
    await this.record(
      {
        adId: creative.adId,
        placementId: placement.id,
        eventType: 'AD_LOADED',
        movieId: context.movieId ?? null,
        sessionHash: viewer.sessionHash,
        userId: viewer.userId,
      },
      viewer,
      creative.provider,
    )

    return { ad: creative, reason: 'ok' }
  }

  /**
   * Ad break schedule for one playback session.
   *
   * Mid-rolls are only planned for long titles and are spaced out; the number
   * is additionally bounded by the hourly cap so a long film cannot exceed it.
   */
  async planBreaks(
    viewer: AdViewer,
    options: { movieId: string; durationSeconds: number | null },
  ): Promise<AdBreak[]> {
    const policy = this.policy
    if (!this.adsAllowed(viewer, policy)) return []

    const placements = await this.listPlacements()
    const breaks: AdBreak[] = []

    const preroll = placements.find((p) => p.type === 'PREROLL' && p.enabled)
    if (preroll && this.typeAllowed('PREROLL', viewer, policy)) {
      // A placement may tighten the global cap; honour the stricter number.
      const prerollPolicy = this.mergePolicy(preroll.config)
      const used = await this.cache.rawCount(this.frequencyKey('PREROLL', viewer))
      if (used < prerollPolicy.MAX_PREROLL_PER_SESSION) {
        breaks.push({ offsetSeconds: 0, type: 'PREROLL', placementId: preroll.id })
      }
    }

    const midroll = placements.find((p) => p.type === 'MIDROLL' && p.enabled)
    const duration = options.durationSeconds ?? 0
    if (
      midroll &&
      this.typeAllowed('MIDROLL', viewer, policy) &&
      duration >= policy.MIDROLL_MIN_DURATION_SECONDS
    ) {
      const midrollPolicy = this.mergePolicy(midroll.config)
      const hourlyUsed = await this.cache.rawCount(this.frequencyKey('MIDROLL', viewer))
      const remaining = Math.max(0, midrollPolicy.MAX_MIDROLL_PER_HOUR - Math.max(0, hourlyUsed))
      const spacing = Math.max(600, midrollPolicy.MIDROLL_SPACING_SECONDS)
      const slots = Math.min(
        remaining,
        Math.max(0, Math.floor(duration / spacing) - 1),
        Math.ceil((duration / HOUR_SECONDS) * midrollPolicy.MAX_MIDROLL_PER_HOUR),
      )
      for (let index = 1; index <= slots; index++) {
        const offset = Math.round(spacing * index)
        // Never interrupt the final two minutes.
        if (offset > duration - 120) break
        breaks.push({ offsetSeconds: offset, type: 'MIDROLL', placementId: midroll.id })
      }
    }

    const postroll = placements.find((p) => p.type === 'POSTROLL' && p.enabled)
    if (postroll && this.typeAllowed('POSTROLL', viewer, policy)) {
      breaks.push({ offsetSeconds: -1, type: 'POSTROLL', placementId: postroll.id })
    }

    return breaks
  }

  /* --------------------------------------------------------------- tracking */

  /** Persists the client-reported funnel and mirrors it to the provider. */
  async trackEvents(events: AdEventBody[], viewer: AdViewer): Promise<{ accepted: number }> {
    const placements = await this.listPlacements()
    const byId = new Map(placements.map((placement) => [placement.id, placement]))
    let accepted = 0

    for (const event of events) {
      const placement = byId.get(event.placementId)
      if (!placement) continue
      const providerName = placement.provider || this.defaultProvider
      await this.record(
        {
          adId: event.adId,
          placementId: placement.id,
          eventType: event.eventType,
          movieId: event.movieId ?? null,
          positionSeconds: event.positionSeconds ?? null,
          sessionHash: viewer.sessionHash,
          userId: viewer.userId,
          errorCode: event.errorCode ?? null,
        },
        viewer,
        providerName,
      )
      accepted++
    }
    return { accepted }
  }

  /* ------------------------------------------------------------ placements */

  async listPlacements(): Promise<AdPlacementDto[]> {
    const rows = await this.cache.wrap('cache:ads:placements', 60, async () =>
      this.prisma.adPlacement.findMany({ orderBy: { type: 'asc' } }),
    )
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      type: row.type,
      provider: row.provider,
      enabled: row.enabled,
      config: (row.config ?? {}) as Record<string, unknown>,
    }))
  }

  async invalidatePlacements(): Promise<void> {
    await this.cache.del('cache:ads:placements')
  }

  private async findPlacement(slugOrId: string): Promise<AdPlacementDto | null> {
    const placements = await this.listPlacements()
    return placements.find((p) => p.slug === slugOrId || p.id === slugOrId) ?? null
  }

  async requirePlacement(slugOrId: string): Promise<AdPlacementDto> {
    const placement = await this.findPlacement(slugOrId)
    if (!placement) throw notFound('Ad placement')
    return placement
  }

  /* ---------------------------------------------------------------- policy */

  /** Placement config may tighten (or relax) the global policy. */
  mergePolicy(config: Record<string, unknown>): AdFrequencyPolicy {
    const merged: AdFrequencyPolicy = { ...this.policy }
    for (const key of Object.keys(DEFAULT_AD_POLICY) as Array<keyof AdFrequencyPolicy>) {
      const value = config[key]
      if (value === undefined || value === null) continue
      if (typeof merged[key] === 'number' && typeof value === 'number') {
        ;(merged[key] as number) = value
      } else if (typeof merged[key] === 'boolean' && typeof value === 'boolean') {
        ;(merged[key] as boolean) = value
      }
    }
    return merged
  }

  private adsAllowed(viewer: AdViewer, policy: AdFrequencyPolicy): boolean {
    if (viewer.plan === 'PREMIUM') return policy.PREMIUM_USER_ADS_ENABLED
    return policy.FREE_USER_ADS_ENABLED
  }

  private typeAllowed(type: AdType, viewer: AdViewer, policy: AdFrequencyPolicy): boolean {
    if (!this.adsAllowed(viewer, policy)) return false
    const allowed =
      viewer.plan === 'PREMIUM' ? policy.PREMIUM_ALLOWED_TYPES : policy.FREE_ALLOWED_TYPES
    return allowed.includes(type)
  }

  private checkEligibility(
    type: AdType,
    viewer: AdViewer,
    policy: AdFrequencyPolicy,
  ): AdSlotResponse['reason'] | null {
    if (viewer.plan === 'PREMIUM' && !policy.PREMIUM_USER_ADS_ENABLED) return 'premium'
    if (!this.adsAllowed(viewer, policy)) return 'disabled'
    if (!this.typeAllowed(type, viewer, policy)) return 'disabled'
    // Third-party ad networks require advertising consent where configured.
    if (this.env.CONSENT_REQUIRED && !viewer.consent.advertising) return 'no_consent'
    return null
  }

  private frequencyKey(type: AdType, viewer: AdViewer): string {
    const identity = viewer.sessionHash ?? viewer.userId ?? 'anon'
    return `ads:cap:${type.toLowerCase()}:${identity}`
  }

  private cooldownKey(viewer: AdViewer): string {
    const identity = viewer.sessionHash ?? viewer.userId ?? 'anon'
    return `ads:cooldown:${identity}`
  }

  /**
   * Read-only cap check. Video ads fail *closed* when the counter is
   * unavailable (Redis down) so an outage cannot flood viewers with ads;
   * banners fail open because they are non-intrusive.
   */
  private async checkFrequency(
    type: AdType,
    viewer: AdViewer,
    policy: AdFrequencyPolicy,
  ): Promise<AdSlotResponse['reason'] | null> {
    if (type === 'BANNER' || type === 'NATIVE') return null

    const cooldownTtl = await this.cache.ttl(this.cooldownKey(viewer))
    if (cooldownTtl > 0) return 'frequency_capped'

    const used = await this.cache.rawCountOrNull(this.frequencyKey(type, viewer))
    if (used === null) {
      // Counter unavailable: refuse the video ad rather than risk flooding a
      // viewer during a cache outage.
      return 'frequency_capped'
    }
    if (type === 'PREROLL' && used >= policy.MAX_PREROLL_PER_SESSION) return 'frequency_capped'
    if (type === 'MIDROLL' && used >= policy.MAX_MIDROLL_PER_HOUR) return 'frequency_capped'
    return null
  }

  private async consumeFrequency(
    type: AdType,
    viewer: AdViewer,
    policy: AdFrequencyPolicy,
  ): Promise<void> {
    if (type === 'BANNER' || type === 'NATIVE') return
    const window = type === 'PREROLL' ? SESSION_WINDOW_SECONDS : HOUR_SECONDS
    const count = await this.cache.incrementWindow(this.frequencyKey(type, viewer), window)
    if (count === -1) return
    if (policy.AD_COOLDOWN_SECONDS > 0) {
      await this.cache.set(this.cooldownKey(viewer), 1, policy.AD_COOLDOWN_SECONDS)
    }
  }

  /* -------------------------------------------------------------- internals */

  private async record(
    event: AdTrackingEvent,
    viewer: AdViewer,
    providerName: string,
  ): Promise<void> {
    const data: Prisma.AdEventUncheckedCreateInput = {
      // A user id is only attached when advertising consent was granted;
      // otherwise the row stays pseudonymous.
      userId: viewer.consent.advertising ? (event.userId ?? null) : null,
      placementId: event.placementId,
      adId: event.adId.slice(0, 128),
      eventType: event.eventType,
      movieId: event.movieId ?? null,
      positionSeconds:
        event.positionSeconds === null || event.positionSeconds === undefined
          ? null
          : Math.floor(event.positionSeconds),
      sessionHash: event.sessionHash ?? null,
      provider: providerName,
      errorCode: event.errorCode ?? null,
    }

    try {
      await this.prisma.adEvent.create({ data })
    } catch {
      // Telemetry must never break ad delivery.
      return
    }

    const provider = this.providers.get(providerName)
    if (!provider) return
    try {
      switch (event.eventType) {
        case 'AD_IMPRESSION':
          await provider.trackImpression(event)
          break
        case 'AD_CLICK':
          await provider.trackClick(event)
          break
        case 'AD_START':
          await provider.trackStart(event)
          break
        case 'AD_COMPLETE':
          await provider.trackComplete(event)
          break
        case 'AD_SKIP':
          await provider.trackSkip(event)
          break
        default:
          break
      }
    } catch {
      // Provider-side tracking failures are non-fatal.
    }
  }
}
