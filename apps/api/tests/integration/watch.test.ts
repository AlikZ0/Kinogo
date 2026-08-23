import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  auth,
  consented,
  createHarness,
  login,
  reset,
  seedFixtures,
  type SeedResult,
  type TestHarness,
} from '../helpers/app.js'

describe('playback and watch progress', () => {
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

  describe('GET /watch/:movieId', () => {
    it('caps a free viewer at 720p and marks 1080p as locked', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const response = await harness.app.inject({
        method: 'GET',
        url: '/watch/test-published',
        headers: { ...auth(session.token), ...consented('free-session-0001') },
      })

      expect(response.statusCode).toBe(200)
      const playback = response.json().playback
      expect(playback.maxQuality).toBe('Q720')
      const locked = playback.qualities.filter((quality: { locked: boolean }) => quality.locked)
      expect(locked.map((quality: { quality: string }) => quality.quality)).toEqual(['Q1080'])
      // 1080p must not be the stream that was handed out.
      expect(playback.hlsUrl).toContain('720')
    })

    it('gives a premium viewer the 1080p rendition and no locks', async () => {
      const session = await login(harness.app, fixtures.users.premium.email)
      const response = await harness.app.inject({
        method: 'GET',
        url: '/watch/test-published',
        headers: { ...auth(session.token), ...consented('premium-session-01') },
      })

      const playback = response.json().playback
      expect(playback.maxQuality).toBe('Q1080')
      expect(playback.qualities.every((quality: { locked: boolean }) => !quality.locked)).toBe(true)
      expect(playback.hlsUrl).toContain('1080')
    })

    it('refuses a premium-only title for a free viewer', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const response = await harness.app.inject({
        method: 'GET',
        url: '/watch/test-premium-only',
        headers: auth(session.token),
      })
      expect(response.statusCode).toBe(403)
      expect(response.json().error.code).toBe('PREMIUM_REQUIRED')
    })

    it('never advertises DRM', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/watch/test-published' })
      expect(response.json().playback.drm).toBeNull()
    })

    it('serves anonymous viewers at the free ceiling', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/watch/test-published' })
      expect(response.statusCode).toBe(200)
      expect(response.json().playback.maxQuality).toBe('Q720')
    })

    it('404s for a draft title', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/watch/test-draft' })
      expect(response.statusCode).toBe(404)
    })

    it('returns subtitle tracks and an expiry', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/watch/test-published' })
      const playback = response.json().playback
      expect(Array.isArray(playback.subtitles)).toBe(true)
      expect(new Date(playback.expiresAt).getTime()).toBeGreaterThan(Date.now())
    })
  })

  describe('POST /watch/:movieId/progress', () => {
    it('requires authentication', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/watch/test-published/progress',
        payload: { progressSeconds: 10 },
      })
      expect(response.statusCode).toBe(401)
    })

    it('stores progress and reports a percentage', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const response = await harness.app.inject({
        method: 'POST',
        url: '/watch/test-published/progress',
        headers: auth(session.token),
        payload: { progressSeconds: 3000, durationSeconds: 6000 },
      })

      expect(response.statusCode).toBe(200)
      const item = response.json().item
      expect(item.progressSeconds).toBe(3000)
      expect(item.percent).toBe(50)
      expect(item.completed).toBe(false)
    })

    it('marks a title complete past the threshold', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const response = await harness.app.inject({
        method: 'POST',
        url: '/watch/test-published/progress',
        headers: auth(session.token),
        payload: { progressSeconds: 5900, durationSeconds: 6000 },
      })
      expect(response.json().item.completed).toBe(true)
    })

    it('is idempotent per title — one row, latest position', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      for (const seconds of [100, 200, 300]) {
        await harness.app.inject({
          method: 'POST',
          url: '/watch/test-published/progress',
          headers: auth(session.token),
          payload: { progressSeconds: seconds, durationSeconds: 6000 },
        })
      }
      const rows = await harness.prisma.watchHistory.findMany({
        where: { userId: fixtures.users.viewer.id },
      })
      expect(rows).toHaveLength(1)
      expect(rows[0]?.progressSeconds).toBe(300)
    })

    it('rejects an implausible position', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const response = await harness.app.inject({
        method: 'POST',
        url: '/watch/test-published/progress',
        headers: auth(session.token),
        payload: { progressSeconds: 999_999 },
      })
      expect(response.statusCode).toBe(400)
    })
  })

  describe('resume behaviour', () => {
    it('offers a resume point slightly before the stored position', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      await harness.app.inject({
        method: 'POST',
        url: '/watch/test-published/progress',
        headers: auth(session.token),
        payload: { progressSeconds: 1200, durationSeconds: 6000 },
      })

      const response = await harness.app.inject({
        method: 'GET',
        url: '/watch/test-published',
        headers: auth(session.token),
      })
      // Rewound by WATCH.resumeRewindSeconds so the cut feels natural.
      expect(response.json().playback.startPositionSeconds).toBe(1195)
    })

    it('starts from zero once a title is finished', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      await harness.app.inject({
        method: 'POST',
        url: '/watch/test-published/progress',
        headers: auth(session.token),
        payload: { progressSeconds: 6000, durationSeconds: 6000 },
      })
      const response = await harness.app.inject({
        method: 'GET',
        url: '/watch/test-published',
        headers: auth(session.token),
      })
      expect(response.json().playback.startPositionSeconds).toBe(0)
    })

    it('ignores a position below the resume threshold', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      await harness.app.inject({
        method: 'POST',
        url: '/watch/test-published/progress',
        headers: auth(session.token),
        payload: { progressSeconds: 5, durationSeconds: 6000 },
      })
      const response = await harness.app.inject({
        method: 'GET',
        url: '/watch/test-published',
        headers: auth(session.token),
      })
      expect(response.json().playback.startPositionSeconds).toBe(0)
    })
  })

  describe('history', () => {
    it('lists entries newest first and supports the completed filter', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      await harness.app.inject({
        method: 'POST',
        url: '/watch/test-published/progress',
        headers: auth(session.token),
        payload: { progressSeconds: 500, durationSeconds: 6000 },
      })
      await harness.app.inject({
        method: 'POST',
        url: '/watch/test-long-film/progress',
        headers: auth(session.token),
        payload: { progressSeconds: 9000, durationSeconds: 9000 },
      })

      const all = await harness.app.inject({
        method: 'GET',
        url: '/history',
        headers: auth(session.token),
      })
      expect(all.json().meta.total).toBe(2)

      const finished = await harness.app.inject({
        method: 'GET',
        url: '/history?completed=true',
        headers: auth(session.token),
      })
      expect(finished.json().items).toHaveLength(1)
      expect(finished.json().items[0].movie.slug).toBe('test-long-film')
    })

    it('surfaces unfinished titles under continue watching', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      await harness.app.inject({
        method: 'POST',
        url: '/watch/test-published/progress',
        headers: auth(session.token),
        payload: { progressSeconds: 500, durationSeconds: 6000 },
      })

      const response = await harness.app.inject({
        method: 'GET',
        url: '/history/continue',
        headers: auth(session.token),
      })
      expect(response.json().items).toHaveLength(1)
      expect(response.json().items[0].progress.percent).toBeGreaterThan(0)
    })

    it('deletes a single entry and clears everything', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      await harness.app.inject({
        method: 'POST',
        url: '/watch/test-published/progress',
        headers: auth(session.token),
        payload: { progressSeconds: 500, durationSeconds: 6000 },
      })

      const removed = await harness.app.inject({
        method: 'DELETE',
        url: `/history/${fixtures.movies.published}`,
        headers: auth(session.token),
      })
      expect(removed.statusCode).toBe(200)
      expect(await harness.prisma.watchHistory.count()).toBe(0)

      const cleared = await harness.app.inject({
        method: 'DELETE',
        url: '/history',
        headers: auth(session.token),
      })
      expect(cleared.statusCode).toBe(200)
    })
  })
})
