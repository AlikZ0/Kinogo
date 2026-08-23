import type { QualityOption, SubtitleTrack } from '@streambox/types'
import { notFound, serviceUnavailable } from '../../lib/errors.js'
import {
  buildQualityOptions,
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

interface CloudTicketResponse {
  url?: string
  hlsUrl?: string
  fallbackUrl?: string | null
  expiresAt?: string
  subtitles?: unknown
}

/**
 * Provider for a hosted video platform (Mux, Cloudflare Stream, Bunny, an
 * in-house packager — anything that mints signed playback URLs over HTTP).
 *
 * Contract expected from `VIDEO_API_BASE_URL`:
 *
 *   POST {base}/playback
 *   Authorization: Bearer {VIDEO_API_KEY}
 *   { assetId, quality, ttlSeconds, viewerHash }
 *   -> 200 { hlsUrl | url, fallbackUrl?, expiresAt?, subtitles? }
 *
 * When no API base is configured the provider degrades to signing the
 * configured CDN directly, which is the correct behaviour for a plain
 * origin + edge setup. The API key stays server-side in every path.
 */
export class CloudVideoProvider implements VideoProvider {
  readonly name = 'cloud'

  constructor(
    private readonly config: VideoProviderConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private get hasRemoteApi(): boolean {
    return this.config.apiBaseUrl.length > 0 && this.config.apiKey.length > 0
  }

  async getPlaybackUrl(request: PlaybackRequest): Promise<PlaybackTicket> {
    const asset = selectAsset(request)
    if (!asset) throw notFound('Playable video')

    const assetId = asset.externalId ?? asset.hlsUrl ?? asset.playbackUrl
    if (!assetId) throw notFound('Playable video')

    if (!this.hasRemoteApi) {
      const signed = signCdnUrl(this.toPath(assetId, asset.quality), this.config, {
        clientHash: request.clientHash,
      })
      return { hlsUrl: signed.url, fallbackUrl: null, expiresAt: signed.expiresAt, drm: null }
    }

    const response = await this.request<CloudTicketResponse>('/playback', {
      assetId,
      quality: asset.quality,
      ttlSeconds: this.config.urlTtlSeconds,
      viewerHash: request.clientHash ?? null,
    })

    const url = response.hlsUrl ?? response.url
    if (!url) throw serviceUnavailable('Video provider', 'playback response had no URL')

    return {
      hlsUrl: url,
      fallbackUrl: response.fallbackUrl ?? null,
      expiresAt: response.expiresAt
        ? new Date(response.expiresAt)
        : new Date(Date.now() + this.config.urlTtlSeconds * 1000),
      drm: null,
    }
  }

  async getSubtitles(request: PlaybackRequest): Promise<SubtitleTrack[]> {
    const asset = selectAsset(request) ?? request.assets[0]
    // Locally configured tracks win; they are what the operator uploaded.
    const local = asset ? parseSubtitles(asset.subtitles) : []
    if (local.length > 0 || !this.hasRemoteApi || !asset?.externalId) return local

    try {
      const response = await this.request<CloudTicketResponse>('/subtitles', {
        assetId: asset.externalId,
      })
      return parseSubtitles(response.subtitles)
    } catch {
      return local
    }
  }

  async getAvailableQualities(request: PlaybackRequest): Promise<QualityOption[]> {
    return buildQualityOptions(request)
  }

  private toPath(assetId: string, quality: string): string {
    if (assetId.startsWith('/') || assetId.startsWith('http')) return assetId
    return `/${assetId}/${quality.toLowerCase()}/master.m3u8`
  }

  private async request<T>(path: string, body: Record<string, unknown>): Promise<T> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 5000)
    try {
      const response = await this.fetchImpl(
        `${this.config.apiBaseUrl.replace(/\/+$/, '')}${path}`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${this.config.apiKey}`,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        },
      )
      if (!response.ok) {
        throw serviceUnavailable('Video provider', `status ${response.status}`)
      }
      return (await response.json()) as T
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw serviceUnavailable('Video provider', 'request timed out')
      }
      throw error
    } finally {
      clearTimeout(timer)
    }
  }
}
