import type { PlanDto } from '@streambox/types'

/**
 * Plan catalogue. Prices are placeholders — a real deployment should read them
 * from the PaymentProvider so there is a single source of truth.
 */
export const PLANS: PlanDto[] = [
  {
    plan: 'FREE',
    name: 'Free',
    priceCents: 0,
    currency: 'USD',
    interval: 'none',
    maxQuality: 'Q720',
    adsEnabled: true,
    features: [
      'Full catalogue access',
      'Up to 720p playback',
      'Watch history & favourites',
      'Ad-supported (limited pre-roll and mid-roll)',
    ],
  },
  {
    plan: 'PREMIUM',
    name: 'Premium',
    priceCents: 799,
    currency: 'USD',
    interval: 'month',
    maxQuality: 'Q1080',
    adsEnabled: false,
    features: [
      'No advertising at all',
      'Full HD 1080p playback',
      'Downloads-ready playback tokens',
      'Early access to new releases',
      'Cancel any time',
    ],
  },
]

export function planByName(plan: string): PlanDto {
  return PLANS.find((p) => p.plan === plan) ?? (PLANS[0] as PlanDto)
}
