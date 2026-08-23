import type { AnalyticsEventType } from '@streambox/types'

export interface AnalyticsEvent {
  type: AnalyticsEventType | string
  /** Only set for signed-in users; never derived from a tracking cookie. */
  userId?: string | null
  /** Salted hash of the client session id — pseudonymous by construction. */
  sessionHash?: string | null
  movieId?: string | null
  path?: string | null
  props?: Record<string, string | number | boolean | null>
  occurredAt?: Date
}

/**
 * First-party analytics sink.
 *
 * Implementations must never forward events to an advertising platform: that
 * path goes through AdProvider and is gated on advertising consent.
 */
export interface AnalyticsProvider {
  readonly name: string
  track(event: AnalyticsEvent): Promise<void>
  trackBatch(events: AnalyticsEvent[]): Promise<void>
  flush(): Promise<void>
}
