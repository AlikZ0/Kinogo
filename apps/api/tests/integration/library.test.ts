import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  auth,
  createHarness,
  login,
  reset,
  seedFixtures,
  type SeedResult,
  type TestHarness,
} from '../helpers/app.js'

describe('favourites and recommendations', () => {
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

  describe('favourites', () => {
    it('requires authentication', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: `/favorites/${fixtures.movies.published}`,
      })
      expect(response.statusCode).toBe(401)
    })

    it('adds, lists and removes', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)

      const added = await harness.app.inject({
        method: 'POST',
        url: `/favorites/${fixtures.movies.published}`,
        headers: auth(session.token),
      })
      expect(added.statusCode).toBe(201)
      expect(added.json().item.movie.slug).toBe('test-published')

      const list = await harness.app.inject({
        method: 'GET',
        url: '/favorites',
        headers: auth(session.token),
      })
      expect(list.json().meta.total).toBe(1)

      const ids = await harness.app.inject({
        method: 'GET',
        url: '/favorites/ids',
        headers: auth(session.token),
      })
      expect(ids.json().ids).toEqual([fixtures.movies.published])

      const removed = await harness.app.inject({
        method: 'DELETE',
        url: `/favorites/${fixtures.movies.published}`,
        headers: auth(session.token),
      })
      expect(removed.json()).toEqual({ removed: true })
      expect(await harness.prisma.favorite.count()).toBe(0)
    })

    it('is idempotent — adding twice keeps one row', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      await harness.app.inject({
        method: 'POST',
        url: `/favorites/${fixtures.movies.published}`,
        headers: auth(session.token),
      })
      await harness.app.inject({
        method: 'POST',
        url: `/favorites/${fixtures.movies.published}`,
        headers: auth(session.token),
      })
      expect(await harness.prisma.favorite.count()).toBe(1)
    })

    it('reports removal of something that was not saved', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const response = await harness.app.inject({
        method: 'DELETE',
        url: `/favorites/${fixtures.movies.published}`,
        headers: auth(session.token),
      })
      expect(response.json()).toEqual({ removed: false })
    })

    it('404s for an unknown title', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const response = await harness.app.inject({
        method: 'POST',
        url: '/favorites/not-a-real-movie-id',
        headers: auth(session.token),
      })
      expect(response.statusCode).toBe(404)
    })

    it('reflects the favourite flag on the detail payload', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      await harness.app.inject({
        method: 'POST',
        url: `/favorites/${fixtures.movies.published}`,
        headers: auth(session.token),
      })
      const response = await harness.app.inject({
        method: 'GET',
        url: '/movies/test-published',
        headers: auth(session.token),
      })
      expect(response.json().movie.isFavorite).toBe(true)
    })

    it('keeps libraries separate between accounts', async () => {
      const viewer = await login(harness.app, fixtures.users.viewer.email)
      const premium = await login(harness.app, fixtures.users.premium.email)

      await harness.app.inject({
        method: 'POST',
        url: `/favorites/${fixtures.movies.published}`,
        headers: auth(viewer.token),
      })

      const other = await harness.app.inject({
        method: 'GET',
        url: '/favorites',
        headers: auth(premium.token),
      })
      expect(other.json().meta.total).toBe(0)
    })
  })

  describe('recommendations', () => {
    it('falls back to trending for anonymous visitors', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/recommendations' })
      expect(response.statusCode).toBe(200)
      expect(response.json().items.length).toBeGreaterThan(0)
    })

    it('excludes titles the viewer already watched or saved', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)

      // Build a taste profile: watch one drama, save another.
      await harness.app.inject({
        method: 'POST',
        url: '/watch/test-published/progress',
        headers: auth(session.token),
        payload: { progressSeconds: 6000, durationSeconds: 6000 },
      })
      await harness.app.inject({
        method: 'POST',
        url: `/favorites/${fixtures.movies.long}`,
        headers: auth(session.token),
      })

      const response = await harness.app.inject({
        method: 'GET',
        url: '/recommendations?limit=10',
        headers: auth(session.token),
      })
      const ids = response.json().items.map((item: { id: string }) => item.id)
      expect(ids).not.toContain(fixtures.movies.published)
      expect(ids).not.toContain(fixtures.movies.long)
    })

    it('recommends within the viewer’s preferred genres first', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      await harness.app.inject({
        method: 'POST',
        url: `/favorites/${fixtures.movies.published}`,
        headers: auth(session.token),
      })

      const response = await harness.app.inject({
        method: 'GET',
        url: '/recommendations?limit=5',
        headers: auth(session.token),
      })
      const first = response.json().items[0]
      expect(first).toBeDefined()
      // Drama affinity: the remaining drama titles should lead.
      expect(first.genres.map((genre: { slug: string }) => genre.slug)).toContain('drama')
    })

    it('respects the limit', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/recommendations?limit=2' })
      expect(response.json().items.length).toBeLessThanOrEqual(2)
    })
  })

  describe('consent records', () => {
    it('defaults to nothing granted while consent is required', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/consent' })
      expect(response.statusCode).toBe(200)
      const body = response.json()
      expect(body.required).toBe(true)
      expect(body.consent.analytics).toBe(false)
      expect(body.consent.advertising).toBe(false)
      expect(body.consent.essential).toBe(true)
    })

    it('stores a decision and mirrors it into a cookie', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/consent',
        headers: { 'x-session-id': 'consent-session-01' },
        payload: { analytics: true, advertising: false },
      })
      expect(response.statusCode).toBe(200)
      expect(response.json().consent.analytics).toBe(true)

      const cookie = response.cookies.find((entry) => entry.name === 'sb_consent')
      expect(cookie).toBeDefined()
      // Single-encoded JSON: the browser must be able to parse it directly.
      expect(JSON.parse(decodeURIComponent(cookie!.value)).analytics).toBe(true)

      const stored = await harness.prisma.consentRecord.findFirst()
      expect(stored?.analytics).toBe(true)
      expect(stored?.advertising).toBe(false)
      // Only a salted hash of the session id is retained.
      expect(stored?.sessionHash).not.toBe('consent-session-01')
    })

    it('returns the most recent decision for a session', async () => {
      const headers = { 'x-session-id': 'consent-session-02' }
      await harness.app.inject({
        method: 'POST',
        url: '/consent',
        headers,
        payload: { analytics: true, advertising: true },
      })
      await harness.app.inject({
        method: 'POST',
        url: '/consent',
        headers,
        payload: { analytics: false, advertising: false },
      })

      const response = await harness.app.inject({ method: 'GET', url: '/consent', headers })
      expect(response.json().consent.analytics).toBe(false)
    })

    it('ties the decision to the account when signed in', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      await harness.app.inject({
        method: 'POST',
        url: '/consent',
        headers: auth(session.token),
        payload: { analytics: true, advertising: true },
      })
      const stored = await harness.prisma.consentRecord.findFirst()
      expect(stored?.userId).toBe(fixtures.users.viewer.id)
    })
  })

  describe('analytics ingestion', () => {
    it('accepts a batch and keeps it anonymous without consent', async () => {
      const analyticsHarness = await createHarness({ ANALYTICS_PROVIDER: 'database' })
      try {
        const session = await login(analyticsHarness.app, fixtures.users.viewer.email)
        const response = await analyticsHarness.app.inject({
          method: 'POST',
          url: '/analytics/events',
          headers: { ...auth(session.token), 'x-consent': 'analytics=0,advertising=0' },
          payload: {
            events: [{ type: 'page_view', path: '/movies' }],
          },
        })
        expect(response.statusCode).toBe(202)

        await analyticsHarness.ctx.services.analytics.flush()
        const row = await analyticsHarness.prisma.analyticsEvent.findFirst({
          where: { type: 'page_view' },
        })
        expect(row).toBeTruthy()
        // Consent withheld: no visitor-linked fields may be stored.
        expect(row?.userId).toBeNull()
        expect(row?.sessionHash).toBeNull()
      } finally {
        await analyticsHarness.close()
      }
    })

    it('links events to the account once analytics consent is granted', async () => {
      const analyticsHarness = await createHarness({ ANALYTICS_PROVIDER: 'database' })
      try {
        const session = await login(analyticsHarness.app, fixtures.users.viewer.email)
        await analyticsHarness.app.inject({
          method: 'POST',
          url: '/analytics/events',
          headers: { ...auth(session.token), 'x-consent': 'analytics=1,advertising=0' },
          payload: { type: 'movie_view', movieId: fixtures.movies.published },
        })

        await analyticsHarness.ctx.services.analytics.flush()
        const row = await analyticsHarness.prisma.analyticsEvent.findFirst({
          where: { type: 'movie_view' },
        })
        expect(row?.userId).toBe(fixtures.users.viewer.id)
      } finally {
        await analyticsHarness.close()
      }
    })

    it('rejects a non-primitive property value', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/analytics/events',
        payload: { type: 'page_view', props: { nested: { pii: 'no' } } },
      })
      expect(response.statusCode).toBe(400)
    })

    it('rejects an unknown event type', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/analytics/events',
        payload: { type: 'exfiltrate_everything' },
      })
      expect(response.statusCode).toBe(400)
    })
  })
})
