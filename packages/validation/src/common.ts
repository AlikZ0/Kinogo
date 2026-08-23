import { z } from 'zod'
import { PAGINATION } from '@streambox/config'

/** Accepts cuid2 (Prisma default), uuid, or any other opaque id of sane length. */
export const idSchema = z.string().min(8).max(64)

export const slugSchema = z
  .string()
  .min(1)
  .max(140)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Must be a lowercase slug')

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce
    .number()
    .int()
    .min(1)
    .max(PAGINATION.maxPerPage)
    .default(PAGINATION.defaultPerPage),
})

export type PaginationInput = z.infer<typeof paginationSchema>

/** Removes ASCII control characters (including DEL) without embedding them in source. */
export function stripControlChars(value: string): string {
  let out = ''
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code >= 32 && code !== 127) out += char
  }
  return out
}

/** Trims and strips control characters — applied to every free-text field. */
export const safeText = (max: number) =>
  z
    .string()
    .transform((v) => stripControlChars(v).trim())
    .pipe(z.string().max(max))

export const urlSchema = z.string().url().max(2048)
