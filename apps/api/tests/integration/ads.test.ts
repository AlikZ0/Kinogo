import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  auth,
  consented,
  createHarness,
  eventually,
  login,
  reset,
  seedFixtures,
  type SeedResult,
  type TestHarness,
} from '../helpers/app.js'

describe('advertising', () => {
  let harness: TestHarness
  let fixtures: SeedResult

  beforeAll(async () => {
    harness = await createHarness()
  })
  afterAll(async () => {
    await harness.close()
  })
  beforeEach(async () => {
    await reset(harness)
    fixtures = await seedFixtures()
  })

  /** Each test uses its own session so frequency counters never overlap. */
  let sessionCounter = 0
  const nextSession = () => `ads-session-${(++sessionCounter).toString().padStart(6, '0')}`

  describe('consent gating', () => {
    it('serves nothing without advertising consent', async () => {
      const response = await harness.app.inject({
        method: 'GET',
        url: '/ads/video-preroll',
        headers: { 'x-session-id': nextSession() },
      })
      expect(response.statusCode).toBe(200)
      const body = response.json()
      expect(body.ad).toBeNull()
      expect(body.reason).toBe('no_consent')
    })

    it('serves nothing when only analytics consent was granted', async () => {
      const response = await harness.app.inject({
        method: 'GET',
        url: '/ads/video-preroll',
        headers: { 'x-consent': 'analytics=1,advertising=0', 'x-session-id': nextSession() },
      })
      expect(response.json().reason).toBe('no_consent')
    })

    it('serves a creative once advertising consent is granted', async () => {
      const response = await harness.app.inject({
        method: 'GET',
        url: '/ads/video-preroll',
        headers: consented(nextSession()),
      })
      const body = response.json()
      expect(body.reason).toBe('ok')
      expect(body.ad.type).toBe('PREROLL')
      expect(body.ad.provider).toBe('mock')
      expect(body.ad.skipAfterSeconds).toBe(5)
    })
  })

  describe('premium exemption', () => {
    it('never serves an ad to a premium account', async () => {
      const session = await login(harness.app, fixtures.users.premium.email)
      for (const placement of ['video-preroll', 'home-banner']) {
        const response = await harness.app.inject({
          method: 'GET',
          url: `/ads/${placement}`,
          headers: { ...auth(session.token), ...consented(nextSession()) },
        })
        expect(response.json()).toEqual({ ad: null, reason: 'premium' })
      }
    })

    it('plans no ad breaks for a premium viewer', async () => {
      const session = await login(harness.app, fixtures.users.premium.email)
      const response = await harness.app.inject({
        method: 'GET',
        url: '/watch/test-long-film',
        headers: { ...auth(session.token), ...consented(nextSession()) },
      })
      expect(response.json().playback.adBreaks).toEqual([])
    })
  })

  describe('frequency capping', () => {
    it('allows one pre-roll per session and then caps', async () => {
      const session = nextSession()
      const first = await harness.app.inject({
        method: 'GET',
        url: '/ads/video-preroll',
        headers: consented(session),
      })
      expect(first.json().reason).toBe('ok')

      const second = await harness.app.inject({
        method: 'GET',
        url: '/ads/video-preroll',
        headers: consented(session),
      })
      expect(second.json()).toEqual({ ad: null, reason: 'frequency_capped' })
    })

    it('counts per session, not globally', async () => {
      await harness.app.inject({
        method: 'GET',
        url: '/ads/video-preroll',
        headers: consented(nextSession()),
      })
      const other = await harness.app.inject({
        method: 'GET',
        url: '/ads/video-preroll',
        headers: consented(nextSession()),
      })
      expect(other.json().reason).toBe('ok')
    })

    it('does not cap banners', async () => {
      const session = nextSession()
      for (let index = 0; index < 3; index++) {
        const response = await harness.app.inject({
          method: 'GET',
          url: '/ads/home-banner',
          headers: consented(session),
        })
        expect(response.json().reason).toBe('ok')
      }
    })

    it('reports a disabled placement instead of serving it', async () => {
      await harness.prisma.adPlacement.update({
        where: { id: fixtures.placements.banner },
        data: { enabled: false },
      })
      // The placement list is cached for a minute; clear it as the admin API does.
      await harness.ctx.services.ads.invalidatePlacements()

      const response = await harness.app.inject({
        method: 'GET',
        url: '/ads/home-banner',
        headers: consented(nextSession()),
      })
      expect(response.json()).toEqual({ ad: null, reason: 'disabled' })
    })

    it('reports an unknown placement', async () => {
      const response = await harness.app.inject({
        method: 'GET',
        url: '/ads/does-not-exist',
        headers: consented(nextSession()),
      })
      expect(response.json()).toEqual({ ad: null, reason: 'unknown_placement' })
    })
  })

  describe('break planning', () => {
    it('plans a pre-roll and spaced mid-rolls for a long title', async () => {
      const response = await harness.app.inject({
        method: 'GET',
        url: '/watch/test-long-film',
        headers: consented(nextSession()),
      })
      const breaks = response.json().playback.adBreaks as Array<{
        type: string
        offsetSeconds: number
      }>
      expect(breaks[0]).toMatchObject({ type: 'PREROLL', offsetSeconds: 0 })
      const midrolls = breaks.filter((item) => item.type === 'MIDROLL')
      expect(midrolls.length).toBeGreaterThan(0)
      // Never inside the final two minutes.
      for (const midroll of midrolls) expect(midroll.offsetSeconds).toBeLessThan(150 * 60 - 120)
    })

    it('plans no mid-roll for a title below the minimum duration', async () => {
      const response = await harness.app.inject({
        method: 'GET',
        url: '/watch/test-short-film',
        headers: consented(nextSession()),
      })
      const breaks = response.json().playback.adBreaks as Array<{ type: string }>
      expect(breaks.some((item) => item.type === 'MIDROLL')).toBe(false)
    })

    it('honours a placement-level cap that is stricter than the global policy', async () => {
      await harness.prisma.adPlacement.update({
        where: { id: fixtures.placements.midroll },
        data: { config: { MAX_MIDROLL_PER_HOUR: 0 } },
      })
      await harness.ctx.services.ads.invalidatePlacements()

      const response = await harness.app.inject({
        method: 'GET',
        url: '/watch/test-long-film',
        headers: consented(nextSession()),
      })
      const breaks = response.json().playback.adBreaks as Array<{ type: string }>
      expect(breaks.some((item) => item.type === 'MIDROLL')).toBe(false)
    })
  })

  describe('event tracking', () => {
    it('records the funnel and accepts a batch', async () => {
      const session = nextSession()
      const slot = await harness.app.inject({
        method: 'GET',
        url: '/ads/video-preroll',
        headers: consented(session),
      })
      const ad = slot.json().ad

      const response = await harness.app.inject({
        method: 'POST',
        url: '/ads/events',
        headers: consented(session),
        payload: {
          events: [
            { adId: ad.adId, placementId: ad.placementId, eventType: 'AD_IMPRESSION' },
            { adId: ad.adId, placementId: ad.placementId, eventType: 'AD_START' },
            { adId: ad.adId, placementId: ad.placementId, eventType: 'AD_QUARTILE_25' },
            { adId: ad.adId, placementId: ad.placementId, eventType: 'AD_COMPLETE' },
          ],
        },
      })

      expect(response.statusCode).toBe(202)
      expect(response.json().accepted).toBe(4)

      const rows = await harness.prisma.adEvent.findMany({ where: { adId: ad.adId } })
      const types = rows.map((row) => row.eventType).sort()
      expect(types).toContain('AD_IMPRESSION')
      expect(types).toContain('AD_COMPLETE')
      // The request and load events were recorded server-side too.
      expect(await harness.prisma.adEvent.count()).toBeGreaterThanOrEqual(6)
    })

    it('accepts a single event object as well as a batch', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/ads/events',
        headers: consented(nextSession()),
        payload: {
          adId: 'manual-1',
          placementId: fixtures.placements.banner,
          eventType: 'AD_IMPRESSION',
        },
      })
      expect(response.statusCode).toBe(202)
      expect(response.json().accepted).toBe(1)
    })

    it('rejects an unknown event type', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/ads/events',
        headers: consented(nextSession()),
        payload: {
          adId: 'manual-2',
          placementId: fixtures.placements.banner,
          eventType: 'AD_TELEPORT',
        },
      })
      expect(response.statusCode).toBe(400)
    })

    it('drops events for an unknown placement', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/ads/events',
        headers: consented(nextSession()),
        payload: {
          adId: 'manual-3',
          placementId: 'not-a-real-placement-id',
          eventType: 'AD_IMPRESSION',
        },
      })
      expect(response.json().accepted).toBe(0)
    })

    it('stores no user id when advertising consent is absent', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      await harness.app.inject({
        method: 'POST',
        url: '/ads/events',
        headers: { ...auth(session.token), 'x-consent': 'analytics=1,advertising=0' },
        payload: {
          adId: 'manual-4',
          placementId: fixtures.placements.banner,
          eventType: 'AD_IMPRESSION',
        },
      })
      const row = await harness.prisma.adEvent.findFirst({ where: { adId: 'manual-4' } })
      expect(row?.userId).toBeNull()
    })

    it('attaches the user id when advertising consent was granted', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      await harness.app.inject({
        method: 'POST',
        url: '/ads/events',
        headers: { ...auth(session.token), ...consented(nextSession()) },
        payload: {
          adId: 'manual-5',
          placementId: fixtures.placements.banner,
          eventType: 'AD_CLICK',
        },
      })
      const row = await eventually(
        () => harness.prisma.adEvent.findFirst({ where: { adId: 'manual-5' } }),
        (value) => value !== null,
      )
      expect(row?.userId).toBe(fixtures.users.viewer.id)
    })
  })

  describe('cache outage behaviour', () => {
    it('refuses video ads when the frequency counter cannot be read', async () => {
      // Simulate a Redis outage for the counter read only.
      const original = harness.ctx.cache.rawCountOrNull.bind(harness.ctx.cache)
      harness.ctx.cache.rawCountOrNull = async () => null
      try {
        const response = await harness.app.inject({
          method: 'GET',
          url: '/ads/video-preroll',
          headers: consented(nextSession()),
        })
        // Fails closed: better a missing ad than a flood of them.
        expect(response.json()).toEqual({ ad: null, reason: 'frequency_capped' })
      } finally {
        harness.ctx.cache.rawCountOrNull = original
      }
    })

    it('still serves banners when the counter is unavailable', async () => {
      const original = harness.ctx.cache.rawCountOrNull.bind(harness.ctx.cache)
      harness.ctx.cache.rawCountOrNull = async () => null
      try {
        const response = await harness.app.inject({
          method: 'GET',
          url: '/ads/home-banner',
          headers: consented(nextSession()),
        })
        // Banners are non-intrusive, so they fail open.
        expect(response.json().reason).toBe('ok')
      } finally {
        harness.ctx.cache.rawCountOrNull = original
      }
    })
  })

  describe('placement inventory', () => {
    it('publishes the effective policy for the client', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/ads/placements/list' })
      expect(response.statusCode).toBe(200)
      const body = response.json()
      expect(body.policy.maxPrerollPerSession).toBe(1)
      expect(body.items.length).toBeGreaterThan(0)
      // No provider secrets may leak into this public payload.
      expect(JSON.stringify(body)).not.toContain('apiKey')
    })
  })
})
