import { z } from 'zod'
import { paginationSchema } from './common.js'
import { qualitySchema } from './catalog.js'

export const playbackQuerySchema = z.object({
  /** Optional episode id for series playback. */
  episodeId: z.string().min(8).max(64).optional(),
  quality: qualitySchema.optional(),
})

export const progressSchema = z.object({
  progressSeconds: z.coerce.number().min(0).max(86_400),
  durationSeconds: z.coerce.number().min(0).max(86_400).optional(),
  episodeId: z.string().min(8).max(64).optional(),
  completed: z.coerce.boolean().optional(),
})

export const historyQuerySchema = paginationSchema.extend({
  completed: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
})

export const favoritesQuerySchema = paginationSchema

export type ProgressInput = z.infer<typeof progressSchema>
