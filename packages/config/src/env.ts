import { z } from 'zod'
import { adPolicyFromEnv, type AdFrequencyPolicy } from './ads.js'

/**
 * Server-side environment. Imported only by the API (and scripts) — never by
 * browser bundles, so provider secrets can never leak into the client.
 *
 * Parsing is strict: a missing or malformed secret fails the boot instead of
 * silently degrading security.
 */

const bool = (fallback: boolean) =>
  z
    .enum(['true', 'false', '1', '0', 'yes', 'no', ''])
    .optional()
    .transform((v) => {
      if (v === undefined || v === '') return fallback
      return v === 'true' || v === '1' || v === 'yes'
    })

const int = (fallback: number) =>
  z.coerce.number().int().nonnegative().optional().default(fallback)

const csv = (fallback: string[]) =>
  z
    .string()
    .optional()
    .transform((v) =>
      (v ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .transform((list) => (list.length > 0 ? list : fallback))

const isProd = process.env.NODE_ENV === 'production'
/** In production a weak secret is a hard failure; in dev we only warn. */
const secret = (name: string) =>
  z
    .string()
    .min(isProd ? 32 : 8, `${name} must be at least ${isProd ? 32 : 8} characters`)
    .refine((v) => !isProd || !v.startsWith('change-me'), {
      message: `${name} still holds the example value — set a real secret in production`,
    })

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  CACHE_TTL_SECONDS: int(120),

  API_HOST: z.string().default('0.0.0.0'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  PUBLIC_API_URL: z.string().default('http://localhost:4000'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGINS: csv(['http://localhost:3000', 'http://localhost:3001']),

  JWT_SECRET: secret('JWT_SECRET'),
  JWT_REFRESH_SECRET: secret('JWT_REFRESH_SECRET'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('30d'),
  COOKIE_SECRET: secret('COOKIE_SECRET'),
  COOKIE_DOMAIN: z.string().default('localhost'),
  COOKIE_SECURE: bool(false),

  RATE_LIMIT_MAX: int(300),
  RATE_LIMIT_WINDOW: z.string().default('1 minute'),
  AUTH_RATE_LIMIT_MAX: int(10),

  VIDEO_PROVIDER: z.enum(['mock', 'cloud']).default('mock'),
  VIDEO_API_KEY: z.string().optional().default(''),
  VIDEO_API_BASE_URL: z.string().optional().default(''),
  VIDEO_CDN_BASE_URL: z.string().default('http://localhost:8080/vod'),
  VIDEO_SIGNING_KEY: secret('VIDEO_SIGNING_KEY'),
  VIDEO_URL_TTL_SECONDS: int(3600),

  AD_PROVIDER: z.enum(['mock', 'google']).default('mock'),
  AD_CLIENT_ID: z.string().optional().default(''),
  AD_API_KEY: z.string().optional().default(''),
  AD_TAG_BASE_URL: z.string().optional().default(''),

  ANALYTICS_ENABLED: bool(true),
  ANALYTICS_PROVIDER: z.enum(['console', 'database', 'noop']).default('database'),
  ANALYTICS_SALT: z.string().default('streambox-dev-salt'),

  CONSENT_REQUIRED: bool(true),
  CONSENT_VERSION: int(1),

  PAYMENT_PROVIDER: z.enum(['mock', 'stripe']).default('mock'),
  PAYMENT_API_KEY: z.string().optional().default(''),
  PAYMENT_WEBHOOK_SECRET: z.string().optional().default(''),
  PAYMENT_PRICE_ID_MONTH: z.string().optional().default(''),
  PAYMENT_PRICE_ID_YEAR: z.string().optional().default(''),
  PAYMENT_SUCCESS_URL: z.string().default('http://localhost:3000/premium/success'),
  PAYMENT_CANCEL_URL: z.string().default('http://localhost:3000/premium'),

  STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./storage'),
  STORAGE_PUBLIC_URL: z.string().default('http://localhost:4000/static'),
  S3_BUCKET: z.string().optional().default(''),
  S3_REGION: z.string().optional().default(''),
  S3_ACCESS_KEY_ID: z.string().optional().default(''),
  S3_SECRET_ACCESS_KEY: z.string().optional().default(''),
  S3_ENDPOINT: z.string().optional().default(''),

  MAIL_PROVIDER: z.enum(['console', 'smtp']).default('console'),
  MAIL_FROM: z.string().default('no-reply@streambox.local'),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: int(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASSWORD: z.string().optional().default(''),

  WEB_URL: z.string().default('http://localhost:3000'),

  SEED_ADMIN_EMAIL: z.string().default('admin@streambox.local'),
  SEED_ADMIN_PASSWORD: z.string().default('Admin12345!'),
  SEED_USER_PASSWORD: z.string().default('User12345!'),

  MAX_PREROLL_PER_SESSION: z.string().optional(),
  MAX_MIDROLL_PER_HOUR: z.string().optional(),
  AD_COOLDOWN_SECONDS: z.string().optional(),
  FREE_USER_ADS_ENABLED: z.string().optional(),
  PREMIUM_USER_ADS_ENABLED: z.string().optional(),
  MIDROLL_MIN_DURATION_SECONDS: z.string().optional(),
})

export type Env = z.infer<typeof envSchema> & { adPolicy: AdFrequencyPolicy }

let cached: Env | null = null

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  if (cached) return cached
  const parsed = envSchema.safeParse(source)
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n')
    throw new Error(`Invalid environment configuration:\n${problems}`)
  }
  cached = { ...parsed.data, adPolicy: adPolicyFromEnv(source as Record<string, string>) }
  return cached
}

/** Test helper — forces the next `loadEnv()` to re-parse. */
export function resetEnvCache(): void {
  cached = null
}
