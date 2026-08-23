import { z } from 'zod'
import { safeText } from './common.js'

export const adTypeSchema = z.enum(['BANNER', 'PREROLL', 'MIDROLL', 'POSTROLL', 'NATIVE'])

export const adEventTypeSchema = z.enum([
  'AD_REQUEST',
  'AD_LOADED',
  'AD_IMPRESSION',
  'AD_START',
  'AD_QUARTILE_25',
  'AD_QUARTILE_50',
  'AD_QUARTILE_75',
  'AD_COMPLETE',
  'AD_SKIP',
  'AD_CLICK',
  'AD_ERROR',
])

export const adSlotQuerySchema = z.object({
  /** Optional context so the provider can target the request. */
  movieId: z.string().min(8).max(64).optional(),
  /** Client-generated, non-personal session identifier used for capping. */
  sessionId: z.string().min(8).max(64).optional(),
  positionSeconds: z.coerce.number().min(0).max(86_400).optional(),
})

export const adEventSchema = z.object({
  adId: z.string().min(1).max(128),
  placementId: z.string().min(1).max(64),
  eventType: adEventTypeSchema,
  movieId: z.string().min(8).max(64).nullish(),
  sessionId: z.string().min(8).max(64).nullish(),
  positionSeconds: z.coerce.number().min(0).max(86_400).nullish(),
  errorCode: safeText(64).nullish(),
})

export const adEventBatchSchema = z.object({
  events: z.array(adEventSchema).min(1).max(25),
})

export const consentSchema = z.object({
  analytics: z.boolean(),
  advertising: z.boolean(),
  version: z.coerce.number().int().min(1).default(1),
})

export type AdEventBody = z.infer<typeof adEventSchema>
export type ConsentInput = z.infer<typeof consentSchema>
