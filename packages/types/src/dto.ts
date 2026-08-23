import type {
  AdEventType,
  AdType,
  AgeRating,
  AnalyticsEventType,
  ContentType,
  MovieStatus,
  Role,
  SubscriptionPlan,
  SubscriptionStatus,
  VideoQuality,
} from './enums.js'

/* --------------------------------------------------------------- generic */

export interface PaginationMeta {
  page: number
  perPage: number
  total: number
  totalPages: number
  hasNext: boolean
}

export interface Paginated<T> {
  items: T[]
  meta: PaginationMeta
}

export interface ApiErrorBody {
  error: {
    /** Stable machine-readable code, e.g. `INVALID_CREDENTIALS`. */
    code: string
    /** Safe, user-presentable message. */
    message: string
    /** Correlation id, also present in server logs. */
    errorId: string
    /** Field-level validation problems, when applicable. */
    details?: Array<{ path: string; message: string }>
    /** Only populated when NODE_ENV !== 'production'. */
    stack?: string
  }
}

/* ------------------------------------------------------------------ user */

export interface UserDto {
  id: string
  email: string
  displayName: string | null
  role: Role
  emailVerified: boolean
  plan: SubscriptionPlan
  /** True when the account currently has an active PREMIUM subscription. */
  isPremium: boolean
  createdAt: string
}

export interface AuthTokens {
  accessToken: string
  /** Also set as an httpOnly cookie; returned for non-browser clients. */
  refreshToken: string
  expiresIn: number
}

export interface AuthResponse {
  user: UserDto
  tokens: AuthTokens
}

/* ----------------------------------------------------------------- movie */

export interface GenreDto {
  id: string
  name: string
  slug: string
  movieCount?: number
}

export interface MovieSummary {
  id: string
  slug: string
  title: string
  originalTitle: string | null
  year: number | null
  duration: number | null
  ageRating: AgeRating | null
  posterUrl: string | null
  rating: number | null
  type: ContentType
  genres: GenreDto[]
  /** Present on "continue watching" rows. */
  progress?: { progressSeconds: number; percent: number; completed: boolean } | null
}

export interface MovieDetail extends MovieSummary {
  description: string | null
  backdropUrl: string | null
  trailerUrl: string | null
  language: string | null
  status: MovieStatus
  popularity: number
  viewCount: number
  /** Attribution / licence note — required for public-domain demo content. */
  licenseNote: string | null
  isFavorite: boolean
  seasons?: SeasonDto[]
  createdAt: string
  updatedAt: string
}

export interface SeasonDto {
  id: string
  number: number
  title: string | null
  episodes: EpisodeDto[]
}

export interface EpisodeDto {
  id: string
  number: number
  title: string
  description: string | null
  duration: number | null
  thumbnailUrl: string | null
}

/* -------------------------------------------------------------- playback */

export interface SubtitleTrack {
  language: string
  label: string
  url: string
  default?: boolean
}

export interface QualityOption {
  quality: VideoQuality
  label: string
  height: number
  /** True when the current plan is not allowed to select this rendition. */
  locked: boolean
}

export interface PlaybackResponse {
  movieId: string
  title: string
  /** Short-lived, signed HLS manifest URL produced by the VideoProvider. */
  hlsUrl: string
  /** Optional progressive fallback (used by browsers without HLS support). */
  fallbackUrl: string | null
  drm: null
  expiresAt: string
  subtitles: SubtitleTrack[]
  qualities: QualityOption[]
  maxQuality: VideoQuality
  startPositionSeconds: number
  duration: number | null
  /** Ad breaks the client must honour, in playback seconds. */
  adBreaks: AdBreak[]
  nextEpisode: { id: string; title: string; slug: string } | null
}

export interface AdBreak {
  /** `0` = pre-roll, `-1` = post-roll, otherwise the mid-roll offset. */
  offsetSeconds: number
  type: 'PREROLL' | 'MIDROLL' | 'POSTROLL'
  placementId: string
}

/* ---------------------------------------------------------------- watch */

export interface WatchHistoryItem {
  id: string
  movie: MovieSummary
  progressSeconds: number
  percent: number
  completed: boolean
  updatedAt: string
}

export interface FavoriteItem {
  id: string
  movie: MovieSummary
  createdAt: string
}

/* ------------------------------------------------------------------ ads */

export interface AdCreative {
  /** Unique per served ad; echoed back on every tracking event. */
  adId: string
  placementId: string
  type: AdType
  provider: string
  title: string
  clickUrl: string | null
  /** VAST tag URL for video ads — rendered by the provider SDK/player. */
  vastTagUrl?: string | null
  /** Direct media file for simple/self-hosted video creatives. */
  mediaUrl?: string | null
  imageUrl?: string | null
  durationSeconds?: number | null
  skipAfterSeconds?: number | null
  width?: number | null
  height?: number | null
  /** Extra provider-specific hints, safe for the browser. */
  meta?: Record<string, string | number | boolean | null>
}

export interface AdSlotResponse {
  /** `null` means: do not render anything (premium, frequency cap, no consent). */
  ad: AdCreative | null
  reason:
    | 'ok'
    | 'premium'
    | 'disabled'
    | 'frequency_capped'
    | 'no_consent'
    | 'no_fill'
    | 'unknown_placement'
}

export interface AdEventInput {
  adId: string
  placementId: string
  eventType: AdEventType
  movieId?: string | null
  positionSeconds?: number | null
  errorCode?: string | null
}

export interface AdPlacementDto {
  id: string
  name: string
  slug: string
  type: AdType
  provider: string
  enabled: boolean
  config: Record<string, unknown>
}

/* --------------------------------------------------------- subscription */

export interface SubscriptionDto {
  plan: SubscriptionPlan
  status: SubscriptionStatus
  startedAt: string | null
  expiresAt: string | null
  cancelAtPeriodEnd: boolean
  provider: string | null
}

export interface CheckoutSession {
  sessionId: string
  /** Where the browser should be redirected to complete payment. */
  checkoutUrl: string
  provider: string
  /** Mock provider only: allows instant activation in development. */
  mock?: boolean
}

export interface PlanDto {
  plan: SubscriptionPlan
  name: string
  priceCents: number
  currency: string
  interval: 'month' | 'year' | 'none'
  maxQuality: VideoQuality
  adsEnabled: boolean
  features: string[]
}

/* ------------------------------------------------------------ analytics */

export interface AnalyticsEventInput {
  type: AnalyticsEventType
  movieId?: string | null
  /** Free-form, non-personal payload (validated + size-capped server side). */
  props?: Record<string, string | number | boolean | null>
  sessionId?: string | null
}

export interface AdminDashboardStats {
  users: { total: number; newLast7Days: number; premium: number }
  movies: { total: number; published: number; draft: number }
  views: { total: number; last7Days: number }
  watchTime: { totalMinutes: number; last7DaysMinutes: number }
  ads: {
    impressions: number
    clicks: number
    ctr: number
    completions: number
    skips: number
    revenuePlaceholderCents: number
  }
  subscriptions: { active: number; canceled: number; mrrPlaceholderCents: number }
  topMovies: Array<{ id: string; title: string; slug: string; views: number }>
  timeline: Array<{ date: string; views: number; impressions: number; clicks: number }>
}

/* ------------------------------------------------------------- consent */

export interface ConsentState {
  essential: true
  analytics: boolean
  advertising: boolean
  version: number
  decidedAt: string | null
}
