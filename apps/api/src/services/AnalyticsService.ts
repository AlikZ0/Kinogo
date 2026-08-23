import type { Env } from '@streambox/config/env'
import type { AnalyticsEvent, AnalyticsProvider } from '../providers/analytics/index.js'

export interface TrackOptions {
  /** Visitor consent as resolved for the current request. */
  consent?: { analytics: boolean; advertising: boolean }
}

/**
 * First-party analytics facade.
 *
 * Privacy rules enforced here, once, for every caller:
 *  - events are never forwarded to an ad network (that path is AdProvider);
 *  - without analytics consent we still count the event, but strip every
 *    visitor-linked field so the row is fully anonymous;
 *  - free-form properties are capped and primitive-only (provider side).
 */
export class AnalyticsService {
  constructor(
    private readonly provider: AnalyticsProvider,
    private readonly env: Env,
  ) {}

  get enabled(): boolean {
    return this.env.ANALYTICS_ENABLED
  }

  async track(event: AnalyticsEvent, options: TrackOptions = {}): Promise<void> {
    if (!this.enabled) return
    await this.provider.track(this.applyConsent(event, options))
  }

  async trackBatch(events: AnalyticsEvent[], options: TrackOptions = {}): Promise<void> {
    if (!this.enabled || events.length === 0) return
    await this.provider.trackBatch(events.map((event) => this.applyConsent(event, options)))
  }

  async flush(): Promise<void> {
    await this.provider.flush()
  }

  private applyConsent(event: AnalyticsEvent, options: TrackOptions): AnalyticsEvent {
    const granted = options.consent?.analytics ?? !this.env.CONSENT_REQUIRED
    if (granted) return event
    return { ...event, userId: null, sessionHash: null }
  }
}
