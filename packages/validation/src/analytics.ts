import { z } from 'zod'

export const analyticsEventTypeSchema = z.enum([
  'page_view',
  'movie_view',
  'watch_start',
  'watch_progress',
  'watch_complete',
  'favorite_add',
  'favorite_remove',
  'search',
  'ad_impression',
  'ad_click',
  'subscription_start',
])

/** Property values are primitives only — this blocks accidental PII objects. */
const propValue = z.union([z.string().max(200), z.number(), z.boolean(), z.null()])

export const analyticsEventSchema = z.object({
  type: analyticsEventTypeSchema,
  movieId: z.string().min(8).max(64).nullish(),
  sessionId: z.string().min(8).max(64).nullish(),
  props: z.record(z.string().max(40), propValue).optional(),
  path: z.string().max(512).optional(),
})

export const analyticsBatchSchema = z.object({
  events: z.array(analyticsEventSchema).min(1).max(50),
})

export type AnalyticsEventBody = z.infer<typeof analyticsEventSchema>
