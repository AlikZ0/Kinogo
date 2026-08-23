import { z } from 'zod'
import { SEARCH } from '@streambox/config'
import { paginationSchema, safeText, slugSchema } from './common.js'

const currentYear = new Date().getUTCFullYear()

export const ageRatingSchema = z.enum(['G', 'PG', 'PG13', 'R', 'NC17'])
export const contentTypeSchema = z.enum(['MOVIE', 'SERIES'])
export const movieStatusSchema = z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED'])
export const qualitySchema = z.enum(['Q360', 'Q480', 'Q720', 'Q1080'])
export const sortSchema = z.enum(['popular', 'newest', 'rating', 'alphabetical'])

/** `?genre=drama,sci-fi` — comma separated slugs. */
const slugList = z
  .string()
  .optional()
  .transform((v) =>
    (v ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  )
  .pipe(z.array(slugSchema).max(10))

export const catalogQuerySchema = paginationSchema.extend({
  genre: slugList,
  yearFrom: z.coerce.number().int().min(1888).max(currentYear + 5).optional(),
  yearTo: z.coerce.number().int().min(1888).max(currentYear + 5).optional(),
  ratingFrom: z.coerce.number().min(0).max(10).optional(),
  language: z.string().max(8).optional(),
  ageRating: ageRatingSchema.optional(),
  type: contentTypeSchema.optional(),
  sort: sortSchema.default('popular'),
  q: safeText(120).optional(),
})

export type CatalogQuery = z.infer<typeof catalogQuerySchema>

export const searchQuerySchema = paginationSchema.extend({
  q: z
    .string()
    .min(SEARCH.minQueryLength, `Enter at least ${SEARCH.minQueryLength} characters`)
    .max(120)
    .transform((v) => v.trim()),
  type: contentTypeSchema.optional(),
})

export const autocompleteQuerySchema = z.object({
  q: z.string().min(SEARCH.minQueryLength).max(120),
  limit: z.coerce.number().int().min(1).max(20).default(SEARCH.autocompleteLimit),
})

export const relatedQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(24).default(12),
})

export const recommendationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(40).default(20),
})
