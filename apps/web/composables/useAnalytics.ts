import type { AnalyticsEventInput, AnalyticsEventType } from '@streambox/types'

/**
 * First-party analytics client.
 *
 * Events are batched and flushed on a timer, on page hide and on unload, which
 * keeps the network quiet during playback. Nothing is sent to an advertising
 * platform from here.
 */
const FLUSH_INTERVAL_MS = 4000
const MAX_BATCH = 20

interface QueuedEvent extends AnalyticsEventInput {
  path?: string
}

const queue: QueuedEvent[] = []
let timer: ReturnType<typeof setTimeout> | null = null
let listenersBound = false

export function useAnalytics() {
  const config = useRuntimeConfig()
  const enabled = config.public.analyticsEnabled

  function flush(useBeacon = false): void {
    if (queue.length === 0) return
    const events = queue.splice(0, queue.length)
    if (import.meta.server) return

    const url = `${config.public.apiBase.replace(/\/+$/, '')}/analytics/events`

    // `sendBeacon` survives page unload, where fetch would be cancelled.
    if (useBeacon && typeof navigator?.sendBeacon === 'function') {
      const blob = new Blob([JSON.stringify({ events })], { type: 'application/json' })
      if (navigator.sendBeacon(url, blob)) return
    }

    void useApi()('/analytics/events', { method: 'POST', body: { events } }).catch(() => {
      // Telemetry loss is acceptable; never surface it to the viewer.
    })
  }

  function schedule(): void {
    if (timer) return
    timer = setTimeout(() => {
      timer = null
      flush()
    }, FLUSH_INTERVAL_MS)
  }

  function bindLifecycle(): void {
    if (listenersBound || import.meta.server) return
    listenersBound = true
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush(true)
    })
    window.addEventListener('pagehide', () => flush(true))
  }

  function track(
    type: AnalyticsEventType | string,
    payload: Omit<QueuedEvent, 'type'> = {},
  ): void {
    if (!enabled || import.meta.server) return
    bindLifecycle()
    queue.push({ type: type as AnalyticsEventType, ...payload })
    if (queue.length >= MAX_BATCH) flush()
    else schedule()
  }

  function trackPageView(path: string): void {
    track('page_view', { path })
  }

  return { enabled, track, trackPageView, flush }
}
