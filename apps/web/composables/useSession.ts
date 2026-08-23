/**
 * Pseudonymous session id.
 *
 * A random value kept in localStorage and sent as `x-session-id`. The API only
 * ever stores a salted hash of it, so ad frequency capping and analytics work
 * without a durable identifier or a tracking cookie.
 */
const STORAGE_KEY = 'sb.session.id'
let cached: string | null = null

export function useSessionId(): string | null {
  if (import.meta.server) return null
  if (cached) return cached
  try {
    const existing = window.localStorage.getItem(STORAGE_KEY)
    if (existing && existing.length >= 8) {
      cached = existing
      return cached
    }
    const generated =
      typeof crypto?.randomUUID === 'function'
        ? crypto.randomUUID()
        : `sb-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`
    window.localStorage.setItem(STORAGE_KEY, generated)
    cached = generated
    return cached
  } catch {
    // Private mode / storage disabled: fall back to a per-page-load value.
    cached ??= `eph-${Math.random().toString(36).slice(2)}`
    return cached
  }
}
