import { z } from 'zod'
import { paginationSchema, safeText, slugSchema, urlSchema } from './common.js'
import {
  ageRatingSchema,
  contentTypeSchema,
  movieStatusSchema,
  qualitySchema,
} from './catalog.js'
import { adTypeSchema } from './ads.js'

const currentYear = new Date().getUTCFullYear()

export const roleSchema = z.enum(['USER', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN'])

/* ------------------------------------------------------------------ movies */

export const movieCreateSchema = z.object({
  title: safeText(200).pipe(z.string().min(1, 'Title is required')),
  slug: slugSchema.optional(),
  originalTitle: safeText(200).nullish(),
  description: safeText(5000).nullish(),
  year: z.coerce.number().int().min(1888).max(currentYear + 5).nullish(),
  duration: z.coerce.number().int().min(1).max(86_400).nullish(),
  ageRating: ageRatingSchema.nullish(),
  posterUrl: urlSchema.nullish(),
  backdropUrl: urlSchema.nullish(),
  trailerUrl: urlSchema.nullish(),
  rating: z.coerce.number().min(0).max(10).nullish(),
  language: z.string().max(8).nullish(),
  type: contentTypeSchema.default('MOVIE'),
  status: movieStatusSchema.default('DRAFT'),
  /** Licence / attribution note — mandatory for third-party or PD content. */
  licenseNote: safeText(500).nullish(),
  genreIds: z.array(z.string().min(8).max(64)).max(20).default([]),
})

export const movieUpdateSchema = movieCreateSchema.partial()

export const movieListQuerySchema = paginationSchema.extend({
  q: safeText(120).optional(),
  status: movieStatusSchema.optional(),
  type: contentTypeSchema.optional(),
  sort: z.enum(['newest', 'title', 'views', 'updated']).default('updated'),
})

/* ------------------------------------------------------------------ videos */

export const videoUpsertSchema = z.object({
  provider: z.string().min(1).max(40).default('mock'),
  /** Provider-side asset identifier. Never a third-party page URL. */
  externalId: safeText(200).nullish(),
  playbackUrl: urlSchema.nullish(),
  hlsUrl: urlSchema.nullish(),
  quality: qualitySchema.default('Q1080'),
  language: z.string().max(8).default('en'),
  subtitles: z
    .array(
      z.object({
        language: z.string().min(2).max(8),
        label: safeText(40),
        url: urlSchema,
        default: z.boolean().optional(),
      }),
    )
    .max(20)
    .default([]),
  isActive: z.boolean().default(true),
  /** Minimum plan required to stream this rendition. */
  requiredPlan: z.enum(['FREE', 'PREMIUM']).default('FREE'),
})

/* ------------------------------------------------------------------ genres */

export const genreCreateSchema = z.object({
  name: safeText(60).pipe(z.string().min(1)),
  slug: slugSchema.optional(),
  description: safeText(500).nullish(),
})

export const genreUpdateSchema = genreCreateSchema.partial()

/* ------------------------------------------------------------------- users */

export const userListQuerySchema = paginationSchema.extend({
  q: safeText(120).optional(),
  role: roleSchema.optional(),
  plan: z.enum(['FREE', 'PREMIUM']).optional(),
})

export const userUpdateSchema = z.object({
  role: roleSchema.optional(),
  isActive: z.boolean().optional(),
  displayName: safeText(60).nullish(),
})

/* ------------------------------------------------------------- placements */

export const placementCreateSchema = z.object({
  name: safeText(80).pipe(z.string().min(1)),
  slug: slugSchema,
  type: adTypeSchema,
  provider: z.string().min(1).max(40).default('mock'),
  enabled: z.boolean().default(true),
  /** Provider-specific config; overrides of the global frequency policy live here. */
  config: z.record(z.string().max(60), z.unknown()).default({}),
})

export const placementUpdateSchema = placementCreateSchema.partial()

export const adStatsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(180).default(30),
  placementId: z.string().min(8).max(64).optional(),
})

export const dashboardQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(180).default(14),
})

export type MovieCreateInput = z.infer<typeof movieCreateSchema>
export type MovieUpdateInput = z.infer<typeof movieUpdateSchema>
export type VideoUpsertInput = z.infer<typeof videoUpsertSchema>
export type PlacementCreateInput = z.infer<typeof placementCreateSchema>
