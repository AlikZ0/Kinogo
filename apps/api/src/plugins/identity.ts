import fp from 'fastify-plugin'
import { COOKIE_NAMES } from '@streambox/config'
import { pseudonymise } from '../lib/crypto.js'

/**
 * Derives the pseudonymous request identity and the consent state.
 *
 * `x-session-id` is a random id the browser generates; we only ever store a
 * salted hash of it, so telemetry and frequency capping work without holding a
 * durable identifier. Consent arrives as a compact header/cookie so the very
 * first request already knows whether ad networks may be contacted.
 */
export default fp(
  async (app) => {
    const { env } = app.ctx

    app.decorateRequest('sessionHash', null)
    app.decorateRequest('clientHash', null)
    // `consent` is a non-nullable object on the request type, so it is only
    // assigned in the hook below (Fastify forbids reference-type decorators).

    app.addHook('onRequest', async (request) => {
      const sessionId = request.headers['x-session-id']
      request.sessionHash =
        typeof sessionId === 'string' && sessionId.length >= 8
          ? pseudonymise(sessionId, env.ANALYTICS_SALT)
          : null
      request.clientHash = pseudonymise(request.ip, env.ANALYTICS_SALT)
      request.consent = parseConsent(
        request.headers['x-consent'],
        request.cookies?.[COOKIE_NAMES.consent],
        env.CONSENT_REQUIRED,
      )
    })
  },
  { name: 'identity', dependencies: ['context', 'security'] },
)

/**
 * Accepts either the compact header (`analytics=1,advertising=0`) or the
 * first-party consent cookie written by the web app.
 */
function parseConsent(
  header: unknown,
  cookieValue: string | undefined,
  consentRequired: boolean,
): { analytics: boolean; advertising: boolean } {
  const fallback = { analytics: !consentRequired, advertising: !consentRequired }
  const raw = typeof header === 'string' && header.length > 0 ? header : cookieValue
  if (!raw) return fallback

  // Cookie may hold URL-encoded JSON written by the browser.
  if (raw.trim().startsWith('%7B') || raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(decodeURIComponent(raw)) as Record<string, unknown>
      return {
        analytics: parsed.analytics === true,
        advertising: parsed.advertising === true,
      }
    } catch {
      return fallback
    }
  }

  const flags = new Map(
    raw.split(',').map((part) => {
      const [key, value] = part.split('=')
      return [key?.trim() ?? '', (value ?? '').trim()]
    }),
  )
  const truthy = (value: string | undefined) => value === '1' || value === 'true'
  if (!flags.has('analytics') && !flags.has('advertising')) return fallback
  return {
    analytics: truthy(flags.get('analytics')),
    advertising: truthy(flags.get('advertising')),
  }
}
