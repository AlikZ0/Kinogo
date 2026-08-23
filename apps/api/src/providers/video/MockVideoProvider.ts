import type { QualityOption, SubtitleTrack } from '@streambox/types'
import { notFound } from '../../lib/errors.js'
import {
  buildQualityOptions,
  isAbsoluteUrl,
  parseSubtitles,
  selectAsset,
  signCdnUrl,
} from './shared.js'
import type {
  PlaybackRequest,
  PlaybackTicket,
  VideoProvider,
  VideoProviderConfig,
} from './types.js'

/**
 * Development / self-hosted provider.
 *
 * - Assets stored as absolute URLs (open test streams, or your own CDN) are
 *   returned as-is.
 * - Relative asset paths are turned into short-lived HMAC-signed CDN URLs.
 *
 * It performs no DRM handling of any kind.
 */
export class MockVideoProvider implements VideoProvider {
  readonly name = 'mock'

  constructor(private readonly config: VideoProviderConfig) {}

  async getPlaybackUrl(request: PlaybackRequest): Promise<PlaybackTicket> {
    const asset = selectAsset(request)
    if (!asset) throw notFound('Playable video')

    const source = asset.hlsUrl ?? asset.playbackUrl
    if (!source) throw notFound('Playable video')

    if (isAbsoluteUrl(source)) {
      return {
        hlsUrl: source,
        fallbackUrl: isAbsoluteUrl(asset.playbackUrl) ? asset.playbackUrl : null,
        expiresAt: new Date(Date.now() + this.config.urlTtlSeconds * 1000),
        drm: null,
      }
    }

    const signed = signCdnUrl(source, this.config, { clientHash: request.clientHash })
    const fallback =
      asset.playbackUrl && !isAbsoluteUrl(asset.playbackUrl)
        ? signCdnUrl(asset.playbackUrl, this.config, { clientHash: request.clientHash }).url
        : (asset.playbackUrl ?? null)

    return {
      hlsUrl: signed.url,
      fallbackUrl: fallback,
      expiresAt: signed.expiresAt,
      drm: null,
    }
  }

  async getSubtitles(request: PlaybackRequest): Promise<SubtitleTrack[]> {
    const asset = selectAsset(request) ?? request.assets[0]
    return asset ? parseSubtitles(asset.subtitles) : []
  }

  async getAvailableQualities(request: PlaybackRequest): Promise<QualityOption[]> {
    return buildQualityOptions(request)
  }
}
