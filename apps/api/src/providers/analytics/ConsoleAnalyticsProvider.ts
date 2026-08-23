import type { AnalyticsEvent, AnalyticsProvider } from './types.js'

/** Writes events to the structured logger — handy in development. */
export class ConsoleAnalyticsProvider implements AnalyticsProvider {
  readonly name = 'console'

  constructor(private readonly log: (event: AnalyticsEvent) => void) {}

  async track(event: AnalyticsEvent): Promise<void> {
    this.log(event)
  }

  async trackBatch(events: AnalyticsEvent[]): Promise<void> {
    for (const event of events) this.log(event)
  }

  async flush(): Promise<void> {}
}

/** Fully disables analytics (`ANALYTICS_ENABLED=false`). */
export class NoopAnalyticsProvider implements AnalyticsProvider {
  readonly name = 'noop'
  async track(): Promise<void> {}
  async trackBatch(): Promise<void> {}
  async flush(): Promise<void> {}
}
