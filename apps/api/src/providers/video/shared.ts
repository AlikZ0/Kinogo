import { QUALITY_HEIGHT, QUALITY_LABEL, type QualityOption, type SubtitleTrack } from '@streambox/types'
import { createHash } from 'node:crypto'
import type { PlaybackRequest, VideoAsset, VideoProviderConfig } from './types.js'

export const QUALITY_ORDER = ['Q360', 'Q480', 'Q720', 'Q1080'] as const

export function qualityRank(quality: string): number {
  const index = QUALITY_ORDER.indexOf(quality as (typeof QUALITY_ORDER)[number])
  return index === -1 ? 0 : index
}

/** Highest rendition the viewer is allowed to receive, given plan + caps. */
export function selectAsset(request: PlaybackRequest): VideoAsset | null {
  const allowed = request.assets
    .filter((asset) => asset.requiredPlan === 'FREE' || request.plan === 'PREMIUM')
    .filter((asset) => qualityRank(asset.quality) <= qualityRank(request.maxQuality))
    .sort((a, b) => qualityRank(b.quality) - qualityRank(a.quality))
  return allowed[0] ?? null
}

export function parseSubtitles(raw: unknown): SubtitleTrack[] {
  if (!Array.isArray(raw)) return []
  const out: SubtitleTrack[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const item = entry as Record<string, unknown>
    if (typeof item.url !== 'string' || typeof item.language !== 'string') continue
    out.push({
      language: item.language,
      label: typeof item.label === 'string' ? item.label : item.language.toUpperCase(),
      url: item.url,
      default: item.default === true,
    })
  }
  return out
}

export function buildQualityOptions(request: PlaybackRequest): QualityOption[] {
  const seen = new Set<string>()
  const options: QualityOption[] = []
  for (const asset of [...request.assets].sort(
    (a, b) => qualityRank(a.quality) - qualityRank(b.quality),
  )) {
    if (seen.has(asset.quality)) continue
    seen.add(asset.quality)
    const planLocked = asset.requiredPlan === 'PREMIUM' && request.plan !== 'PREMIUM'
    const capLocked = qualityRank(asset.quality) > qualityRank(request.maxQuality)
    options.push({
      quality: asset.quality,
      label: QUALITY_LABEL[asset.quality],
      height: QUALITY_HEIGHT[asset.quality],
      locked: planLocked || capLocked,
    })
  }
  return options
}

/**
 * Signed CDN URL, in the exact format nginx's `secure_link` module verifies:
 *
 *   ?expires=<unix>&md5=<base64url(md5(expires + path + cid + secret))>
 *
 * The digest string puts the secret *last*, which is nginx's documented recipe
 * and avoids the length-extension shape of a secret-prefixed digest. The edge
 * (see infra/nginx/nginx.conf) therefore rejects expired or tampered links
 * before they ever reach storage, and the signing key never leaves the server.
 *
 * Point `VIDEO_CDN_BASE_URL` at a CDN with its own signing scheme and implement
 * it in a VideoProvider instead — this helper is for the nginx origin.
 */
export function signCdnUrl(
  path: string,
  config: VideoProviderConfig,
  extra: { clientHash?: string | null } = {},
): { url: string; expiresAt: Date } {
  const expiresAt = new Date(Date.now() + config.urlTtlSeconds * 1000)
  const expires = Math.floor(expiresAt.getTime() / 1000)
  const base = config.cdnBaseUrl.replace(/\/+$/, '')
  const normalisedPath = path.startsWith('/') ? path : `/${path}`
  const url = `${base}${normalisedPath}`
  // Bind the link to one viewer when we have a pseudonymous id for them.
  const cid = extra.clientHash ?? ''

  /*
   * The digest must cover the URI *as nginx sees it*, which includes the
   * location prefix from the CDN base (`/vod/...`). Signing only the asset path
   * would make every link fail validation at the edge.
   */
  const digest = md5Base64Url(`${expires}${uriPath(url, normalisedPath)}${cid}${config.signingKey}`)
  const query = new URLSearchParams({ expires: String(expires), md5: digest })
  if (cid) query.set('cid', cid)

  return { url: `${url}?${query.toString()}`, expiresAt }
}

/** Path component of an absolute URL; falls back to the raw path. */
function uriPath(absolute: string, fallback: string): string {
  try {
    return new URL(absolute).pathname
  } catch {
    return fallback
  }
}

/** nginx expects base64url without padding. */
function md5Base64Url(value: string): string {
  return createHash('md5')
    .update(value)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

/** True for values already pointing at an absolute, externally hosted asset. */
export function isAbsoluteUrl(value: string | null | undefined): boolean {
  return !!value && /^https?:\/\//i.test(value)
}
