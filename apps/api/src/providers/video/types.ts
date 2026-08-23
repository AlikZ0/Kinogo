import type { QualityOption, SubtitleTrack, VideoQuality, SubscriptionPlan } from '@streambox/types'

/** The stored asset. Nothing here is ever sent to a browser verbatim. */
export interface VideoAsset {
  id: string
  movieId: string
  episodeId: string | null
  provider: string
  externalId: string | null
  playbackUrl: string | null
  hlsUrl: string | null
  quality: VideoQuality
  language: string
  subtitles: unknown
  requiredPlan: SubscriptionPlan
}

export interface PlaybackRequest {
  /** All active renditions for the title, highest quality first. */
  assets: VideoAsset[]
  movieId: string
  episodeId?: string | null
  userId?: string | null
  plan: SubscriptionPlan
  /** Highest rendition this viewer's plan may receive. */
  maxQuality: VideoQuality
  /** Pseudonymised client identifier, bound into the signature. */
  clientHash?: string | null
}

export interface PlaybackTicket {
  /** Short-lived HLS master manifest URL. */
  hlsUrl: string
  /** Progressive MP4 fallback for clients without HLS support. */
  fallbackUrl: string | null
  expiresAt: Date
  /** Always null — StreamBox does not implement or bypass any DRM system. */
  drm: null
}

/**
 * Contract every video backend implements.
 *
 * Swapping the provider is a configuration change (`VIDEO_PROVIDER`), never a
 * change to playback business logic.
 */
export interface VideoProvider {
  readonly name: string
  getPlaybackUrl(request: PlaybackRequest): Promise<PlaybackTicket>
  getSubtitles(request: PlaybackRequest): Promise<SubtitleTrack[]>
  getAvailableQualities(request: PlaybackRequest): Promise<QualityOption[]>
}

export interface VideoProviderConfig {
  cdnBaseUrl: string
  signingKey: string
  urlTtlSeconds: number
  apiBaseUrl: string
  apiKey: string
}
