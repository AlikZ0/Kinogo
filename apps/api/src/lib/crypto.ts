import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/** Opaque, URL-safe secret (refresh tokens, reset tokens, ad ids). */
export function randomToken(bytes = 48): string {
  return randomBytes(bytes).toString('base64url')
}

/** Stored instead of the raw token so a DB leak cannot be replayed. */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export function hmac(value: string, key: string): string {
  return createHmac('sha256', key).update(value).digest('hex')
}

/**
 * Salted, truncated hash used for IPs, user agents and session ids.
 *
 * Analytics and frequency capping need a stable per-visitor key but must not
 * retain the identifier itself — this keeps telemetry pseudonymous.
 */
export function pseudonymise(value: string | undefined | null, salt: string): string | null {
  if (!value) return null
  return hmac(value, salt).slice(0, 32)
}

export function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

/** Deterministic 0..1 value — used to spread demo/ranking data without Math.random. */
export function stableUnit(seed: string): number {
  const digest = createHash('sha256').update(seed).digest()
  return digest.readUInt32BE(0) / 0xffffffff
}
