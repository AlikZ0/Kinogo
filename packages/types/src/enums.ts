/**
 * Runtime-safe enum objects shared by API, web and admin.
 *
 * These intentionally mirror the Prisma enums by *name and value* but are
 * declared independently so the frontend never has to import the Prisma
 * client (which is a server-only dependency).
 */

export const Role = {
  USER: 'USER',
  MODERATOR: 'MODERATOR',
  ADMIN: 'ADMIN',
  SUPER_ADMIN: 'SUPER_ADMIN',
} as const
export type Role = (typeof Role)[keyof typeof Role]

/** Ordered from least to most privileged — used by the RBAC guard. */
export const ROLE_RANK: Record<Role, number> = {
  USER: 0,
  MODERATOR: 1,
  ADMIN: 2,
  SUPER_ADMIN: 3,
}

export const SubscriptionPlan = {
  FREE: 'FREE',
  PREMIUM: 'PREMIUM',
} as const
export type SubscriptionPlan = (typeof SubscriptionPlan)[keyof typeof SubscriptionPlan]

export const SubscriptionStatus = {
  ACTIVE: 'ACTIVE',
  PENDING: 'PENDING',
  CANCELED: 'CANCELED',
  EXPIRED: 'EXPIRED',
} as const
export type SubscriptionStatus = (typeof SubscriptionStatus)[keyof typeof SubscriptionStatus]

export const MovieStatus = {
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
  ARCHIVED: 'ARCHIVED',
} as const
export type MovieStatus = (typeof MovieStatus)[keyof typeof MovieStatus]

export const ContentType = {
  MOVIE: 'MOVIE',
  SERIES: 'SERIES',
} as const
export type ContentType = (typeof ContentType)[keyof typeof ContentType]

export const AgeRating = {
  G: 'G',
  PG: 'PG',
  PG13: 'PG13',
  R: 'R',
  NC17: 'NC17',
} as const
export type AgeRating = (typeof AgeRating)[keyof typeof AgeRating]

export const VideoQuality = {
  Q360: 'Q360',
  Q480: 'Q480',
  Q720: 'Q720',
  Q1080: 'Q1080',
} as const
export type VideoQuality = (typeof VideoQuality)[keyof typeof VideoQuality]

export const QUALITY_HEIGHT: Record<VideoQuality, number> = {
  Q360: 360,
  Q480: 480,
  Q720: 720,
  Q1080: 1080,
}

export const QUALITY_LABEL: Record<VideoQuality, string> = {
  Q360: '360p',
  Q480: '480p',
  Q720: '720p',
  Q1080: '1080p',
}

/** Placement slots the ad system knows about. */
export const AdType = {
  BANNER: 'BANNER',
  PREROLL: 'PREROLL',
  MIDROLL: 'MIDROLL',
  POSTROLL: 'POSTROLL',
  NATIVE: 'NATIVE',
} as const
export type AdType = (typeof AdType)[keyof typeof AdType]

export const AdEventType = {
  AD_REQUEST: 'AD_REQUEST',
  AD_LOADED: 'AD_LOADED',
  AD_IMPRESSION: 'AD_IMPRESSION',
  AD_START: 'AD_START',
  AD_QUARTILE_25: 'AD_QUARTILE_25',
  AD_QUARTILE_50: 'AD_QUARTILE_50',
  AD_QUARTILE_75: 'AD_QUARTILE_75',
  AD_COMPLETE: 'AD_COMPLETE',
  AD_SKIP: 'AD_SKIP',
  AD_CLICK: 'AD_CLICK',
  AD_ERROR: 'AD_ERROR',
} as const
export type AdEventType = (typeof AdEventType)[keyof typeof AdEventType]

export const AnalyticsEventType = {
  PAGE_VIEW: 'page_view',
  MOVIE_VIEW: 'movie_view',
  WATCH_START: 'watch_start',
  WATCH_PROGRESS: 'watch_progress',
  WATCH_COMPLETE: 'watch_complete',
  FAVORITE_ADD: 'favorite_add',
  FAVORITE_REMOVE: 'favorite_remove',
  SEARCH: 'search',
  AD_IMPRESSION: 'ad_impression',
  AD_CLICK: 'ad_click',
  SUBSCRIPTION_START: 'subscription_start',
} as const
export type AnalyticsEventType = (typeof AnalyticsEventType)[keyof typeof AnalyticsEventType]

export const ConsentCategory = {
  ESSENTIAL: 'essential',
  ANALYTICS: 'analytics',
  ADVERTISING: 'advertising',
} as const
export type ConsentCategory = (typeof ConsentCategory)[keyof typeof ConsentCategory]

export const CatalogSort = {
  POPULAR: 'popular',
  NEWEST: 'newest',
  RATING: 'rating',
  ALPHABETICAL: 'alphabetical',
} as const
export type CatalogSort = (typeof CatalogSort)[keyof typeof CatalogSort]
