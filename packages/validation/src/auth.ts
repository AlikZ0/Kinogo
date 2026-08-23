import { z } from 'zod'
import { safeText } from './common.js'

export const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/[0-9]/, 'Password must contain a digit')

/**
 * Trim and lower-case *before* validating: a pasted address often carries
 * surrounding whitespace, and rejecting it as malformed would be a bad
 * experience rather than a real validation failure.
 */
export const emailSchema = z
  .string()
  .max(320)
  .transform((v) => v.trim().toLowerCase())
  .pipe(z.string().email('Enter a valid email address').max(254))

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: safeText(60).optional(),
  /** Terms acceptance is recorded for compliance purposes. */
  acceptTerms: z.literal(true, { errorMap: () => ({ message: 'You must accept the terms' }) }),
})

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(128),
})

export const refreshSchema = z.object({
  refreshToken: z.string().min(10).optional(),
})

export const forgotPasswordSchema = z.object({ email: emailSchema })

export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password: passwordSchema,
})

export const verifyEmailSchema = z.object({ token: z.string().min(20).max(200) })

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
})

export const updateProfileSchema = z.object({
  displayName: safeText(60).nullable().optional(),
})

export type RegisterInput = z.infer<typeof registerSchema>
export type LoginInput = z.infer<typeof loginSchema>
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>
