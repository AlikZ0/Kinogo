import { QUALITY_HEIGHT, QUALITY_LABEL, type QualityOption, type SubtitleTrack } from '@streambox/types'
import { hmac } from '../../lib/crypto.js'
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
 * HMAC-signed CDN URL: `?exp=<unix>&sig=<hmac>`.
 *
 * The edge (see infra/nginx) validates the signature, so the manifest URL is
 * useless once it expires and cannot be shared as a permanent hotlink.
 * The signing key never leaves the server.
 */
export function signCdnUrl(
  path: string,
  config: VideoProviderConfig,
  extra: { clientHash?: string | null } = {},
): { url: string; expiresAt: Date } {
  const expiresAt = new Date(Date.now() + config.urlTtlSeconds * 1000)
  const exp = Math.floor(expiresAt.getTime() / 1000)
  const base = config.cdnBaseUrl.replace(/\/+$/, '')
  const normalisedPath = path.startsWith('/') ? path : `/${path}`
  const payload = `${normalisedPath}:${exp}:${extra.clientHash ?? 'anon'}`
  const signature = hmac(payload, config.signingKey).slice(0, 40)
  const query = new URLSearchParams({ exp: String(exp), sig: signature })
  if (extra.clientHash) query.set('cid', extra.clientHash)
  return { url: `${base}${normalisedPath}?${query.toString()}`, expiresAt }
}

/** True for values already pointing at an absolute, externally hosted asset. */
export function isAbsoluteUrl(value: string | null | undefined): boolean {
  return !!value && /^https?:\/\//i.test(value)
}
