import { z } from 'zod'

export const planSchema = z.enum(['FREE', 'PREMIUM'])

export const checkoutSchema = z.object({
  plan: planSchema.default('PREMIUM'),
  interval: z.enum(['month', 'year']).default('month'),
  successUrl: z.string().url().max(2048).optional(),
  cancelUrl: z.string().url().max(2048).optional(),
})

export const activateSchema = z.object({
  sessionId: z.string().min(6).max(128),
})

export type CheckoutInput = z.infer<typeof checkoutSchema>
