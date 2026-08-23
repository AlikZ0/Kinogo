import type { PrismaClient } from '@prisma/client'
import type { AnalyticsEvent, AnalyticsProvider } from './types.js'

const MAX_PROPS = 20
const FLUSH_SIZE = 50
const FLUSH_INTERVAL_MS = 5000

/**
 * Stores events in Postgres through a small write buffer, so a burst of player
 * heartbeats becomes one `createMany` instead of N inserts on the request path.
 */
export class DatabaseAnalyticsProvider implements AnalyticsProvider {
  readonly name = 'database'
  private buffer: AnalyticsEvent[] = []
  private timer: NodeJS.Timeout | null = null

  constructor(
    private readonly prisma: PrismaClient,
    private readonly onError: (error: unknown) => void = () => {},
  ) {}

  async track(event: AnalyticsEvent): Promise<void> {
    this.buffer.push(event)
    if (this.buffer.length >= FLUSH_SIZE) {
      await this.flush()
      return
    }
    this.scheduleFlush()
  }

  async trackBatch(events: AnalyticsEvent[]): Promise<void> {
    this.buffer.push(...events)
    if (this.buffer.length >= FLUSH_SIZE) {
      await this.flush()
      return
    }
    this.scheduleFlush()
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    if (this.buffer.length === 0) return
    const batch = this.buffer
    this.buffer = []
    try {
      await this.prisma.analyticsEvent.createMany({
        data: batch.map((event) => ({
          type: String(event.type).slice(0, 60),
          userId: event.userId ?? null,
          sessionHash: event.sessionHash ?? null,
          movieId: event.movieId ?? null,
          path: event.path ? event.path.slice(0, 512) : null,
          props: sanitiseProps(event.props),
          createdAt: event.occurredAt ?? new Date(),
        })),
      })
    } catch (error) {
      this.onError(error)
    }
  }

  private scheduleFlush(): void {
    if (this.timer) return
    this.timer = setTimeout(() => {
      void this.flush()
    }, FLUSH_INTERVAL_MS)
    this.timer.unref?.()
  }
}

/** Drops anything non-primitive and caps the payload so PII cannot sneak in. */
function sanitiseProps(
  props: AnalyticsEvent['props'],
): Record<string, string | number | boolean | null> {
  if (!props) return {}
  const out: Record<string, string | number | boolean | null> = {}
  let count = 0
  for (const [key, value] of Object.entries(props)) {
    if (count >= MAX_PROPS) break
    if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
      out[key.slice(0, 40)] = typeof value === 'string' ? value.slice(0, 200) : value
      count++
    }
  }
  return out
}
