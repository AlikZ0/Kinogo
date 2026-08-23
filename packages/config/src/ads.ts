import type { AdType } from '@streambox/types'

/**
 * Ad frequency policy.
 *
 * Every number here is configuration — no component or service is allowed to
 * hardcode a cap of its own. Values are overridable per environment through
 * `adPolicyFromEnv()` and, per placement, through `AdPlacement.config`.
 */
export interface AdFrequencyPolicy {
  MAX_PREROLL_PER_SESSION: number
  MAX_MIDROLL_PER_HOUR: number
  AD_COOLDOWN_SECONDS: number
  FREE_USER_ADS_ENABLED: boolean
  PREMIUM_USER_ADS_ENABLED: boolean
  /** Mid-rolls are only inserted into titles at least this long. */
  MIDROLL_MIN_DURATION_SECONDS: number
  /** Spacing between two mid-roll breaks inside one title. */
  MIDROLL_SPACING_SECONDS: number
  /** Seconds before a video ad may be skipped (null = not skippable). */
  SKIP_AFTER_SECONDS: number | null
  /** Placement types a FREE account may be served. */
  FREE_ALLOWED_TYPES: AdType[]
  /** Placement types a PREMIUM account may be served (empty = ad-free). */
  PREMIUM_ALLOWED_TYPES: AdType[]
}

export const DEFAULT_AD_POLICY: AdFrequencyPolicy = {
  MAX_PREROLL_PER_SESSION: 1,
  MAX_MIDROLL_PER_HOUR: 2,
  AD_COOLDOWN_SECONDS: 600,
  FREE_USER_ADS_ENABLED: true,
  PREMIUM_USER_ADS_ENABLED: false,
  MIDROLL_MIN_DURATION_SECONDS: 2700,
  MIDROLL_SPACING_SECONDS: 1800,
  SKIP_AFTER_SECONDS: 5,
  FREE_ALLOWED_TYPES: ['BANNER', 'PREROLL', 'MIDROLL', 'POSTROLL', 'NATIVE'],
  PREMIUM_ALLOWED_TYPES: [],
}

function boolFrom(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback
  return value === 'true' || value === '1' || value === 'yes'
}

function intFrom(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback
}

/** Builds the effective policy from environment variables. */
export function adPolicyFromEnv(env: Record<string, string | undefined>): AdFrequencyPolicy {
  return {
    ...DEFAULT_AD_POLICY,
    MAX_PREROLL_PER_SESSION: intFrom(
      env.MAX_PREROLL_PER_SESSION,
      DEFAULT_AD_POLICY.MAX_PREROLL_PER_SESSION,
    ),
    MAX_MIDROLL_PER_HOUR: intFrom(env.MAX_MIDROLL_PER_HOUR, DEFAULT_AD_POLICY.MAX_MIDROLL_PER_HOUR),
    AD_COOLDOWN_SECONDS: intFrom(env.AD_COOLDOWN_SECONDS, DEFAULT_AD_POLICY.AD_COOLDOWN_SECONDS),
    FREE_USER_ADS_ENABLED: boolFrom(
      env.FREE_USER_ADS_ENABLED,
      DEFAULT_AD_POLICY.FREE_USER_ADS_ENABLED,
    ),
    PREMIUM_USER_ADS_ENABLED: boolFrom(
      env.PREMIUM_USER_ADS_ENABLED,
      DEFAULT_AD_POLICY.PREMIUM_USER_ADS_ENABLED,
    ),
    MIDROLL_MIN_DURATION_SECONDS: intFrom(
      env.MIDROLL_MIN_DURATION_SECONDS,
      DEFAULT_AD_POLICY.MIDROLL_MIN_DURATION_SECONDS,
    ),
  }
}
