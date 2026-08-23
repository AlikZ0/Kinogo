import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  auth,
  createHarness,
  eventually,
  login,
  reset,
  seedFixtures,
  type SeedResult,
  type TestHarness,
} from '../helpers/app.js'

describe('admin surface', () => {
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

  describe('access control', () => {
    it('rejects anonymous requests', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/admin/dashboard' })
      expect(response.statusCode).toBe(401)
    })

    it('rejects a plain viewer', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const response = await harness.app.inject({
        method: 'GET',
        url: '/admin/dashboard',
        headers: auth(session.token),
      })
      expect(response.statusCode).toBe(403)
      expect(response.json().error.code).toBe('INSUFFICIENT_ROLE')
    })

    it('allows a moderator into the catalogue', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)
      const response = await harness.app.inject({
        method: 'GET',
        url: '/admin/movies',
        headers: auth(session.token),
      })
      expect(response.statusCode).toBe(200)
    })

    it('keeps a moderator out of user administration', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)
      const response = await harness.app.inject({
        method: 'GET',
        url: '/admin/users',
        headers: auth(session.token),
      })
      expect(response.statusCode).toBe(403)
    })

    it('keeps a moderator from deleting a title', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)
      const response = await harness.app.inject({
        method: 'DELETE',
        url: `/admin/movies/${fixtures.movies.published}`,
        headers: auth(session.token),
      })
      expect(response.statusCode).toBe(403)
      expect(await harness.prisma.movie.count({ where: { id: fixtures.movies.published } })).toBe(1)
    })

    it('lets an admin delete a title', async () => {
      const session = await login(harness.app, fixtures.users.admin.email)
      const response = await harness.app.inject({
        method: 'DELETE',
        url: `/admin/movies/${fixtures.movies.draft}`,
        headers: auth(session.token),
      })
      expect(response.statusCode).toBe(200)
      expect(await harness.prisma.movie.count({ where: { id: fixtures.movies.draft } })).toBe(0)
    })

    it('revokes sessions immediately when an account is deactivated', async () => {
      const admin = await login(harness.app, fixtures.users.admin.email)
      const victim = await login(harness.app, fixtures.users.viewer.email)

      await harness.app.inject({
        method: 'PATCH',
        url: `/admin/users/${fixtures.users.viewer.id}`,
        headers: auth(admin.token),
        payload: { isActive: false },
      })

      // The refresh token is dead, so the session cannot be renewed.
      const refresh = await harness.app.inject({
        method: 'POST',
        url: '/auth/refresh',
        payload: { refreshToken: victim.refreshToken },
      })
      expect(refresh.statusCode).toBe(401)

      // And the cached identity is dropped, so the access token stops working.
      const me = await harness.app.inject({
        method: 'GET',
        url: '/auth/me',
        headers: auth(victim.token),
      })
      expect(me.statusCode).toBe(401)
    })

    it('refuses to grant a role above the actor’s own', async () => {
      const session = await login(harness.app, fixtures.users.admin.email)
      const response = await harness.app.inject({
        method: 'PATCH',
        url: `/admin/users/${fixtures.users.viewer.id}`,
        headers: auth(session.token),
        payload: { role: 'SUPER_ADMIN' },
      })
      expect(response.statusCode).toBe(403)
    })

    it('refuses self-deactivation', async () => {
      const session = await login(harness.app, fixtures.users.admin.email)
      const response = await harness.app.inject({
        method: 'PATCH',
        url: `/admin/users/${fixtures.users.admin.id}`,
        headers: auth(session.token),
        payload: { isActive: false },
      })
      expect(response.statusCode).toBe(403)
    })
  })

  describe('catalogue management', () => {
    it('creates a draft that is invisible publicly, then publishes it', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)

      const created = await harness.app.inject({
        method: 'POST',
        url: '/admin/movies',
        headers: auth(session.token),
        payload: {
          title: 'Brand New Title',
          description: 'Created by a test.',
          year: 2026,
          duration: 88,
          genreIds: [fixtures.genres.drama],
        },
      })
      expect(created.statusCode).toBe(201)
      const movie = created.json().movie
      expect(movie.slug).toBe('brand-new-title')
      expect(movie.status).toBe('DRAFT')

      const hiddenWhileDraft = await harness.app.inject({
        method: 'GET',
        url: '/movies/brand-new-title',
      })
      expect(hiddenWhileDraft.statusCode).toBe(404)

      const published = await harness.app.inject({
        method: 'POST',
        url: `/admin/movies/${movie.id}/publish`,
        headers: auth(session.token),
        payload: { publish: true },
      })
      expect(published.statusCode).toBe(200)

      // Publishing must invalidate the public cache immediately.
      const visible = await harness.app.inject({ method: 'GET', url: '/movies/brand-new-title' })
      expect(visible.statusCode).toBe(200)
    })

    it('derives a unique slug when titles collide', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)
      const payload = { title: 'Test Published' }
      const created = await harness.app.inject({
        method: 'POST',
        url: '/admin/movies',
        headers: auth(session.token),
        payload,
      })
      expect(created.json().movie.slug).toBe('test-published-2')
    })

    it('does not rewrite the slug when only the title changes', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)
      await harness.app.inject({
        method: 'PATCH',
        url: `/admin/movies/${fixtures.movies.published}`,
        headers: auth(session.token),
        payload: { title: 'Completely Different Title' },
      })
      const movie = await harness.prisma.movie.findUnique({
        where: { id: fixtures.movies.published },
      })
      expect(movie?.title).toBe('Completely Different Title')
      // The public URL must survive an editorial rename.
      expect(movie?.slug).toBe('test-published')
    })

    it('replaces the genre set on update', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)
      await harness.app.inject({
        method: 'PATCH',
        url: `/admin/movies/${fixtures.movies.published}`,
        headers: auth(session.token),
        payload: { genreIds: [fixtures.genres.scifi] },
      })
      const links = await harness.prisma.movieGenre.findMany({
        where: { movieId: fixtures.movies.published },
      })
      expect(links.map((link) => link.genreId)).toEqual([fixtures.genres.scifi])
    })

    it('rejects a title with no name', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)
      const response = await harness.app.inject({
        method: 'POST',
        url: '/admin/movies',
        headers: auth(session.token),
        payload: { title: '   ' },
      })
      expect(response.statusCode).toBe(400)
    })

    it('writes an audit entry for every mutation', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)
      await harness.app.inject({
        method: 'PATCH',
        url: `/admin/movies/${fixtures.movies.published}`,
        headers: auth(session.token),
        payload: { rating: 9.1 },
      })
      const entries = await eventually(
        () => harness.prisma.auditLog.findMany({ where: { action: 'movie.update' } }),
        (rows) => rows.length > 0,
      )
      expect(entries[0]?.actorId).toBe(fixtures.users.moderator.id)
      expect(entries[0]?.entityId).toBe(fixtures.movies.published)
    })
  })

  describe('playback source management', () => {
    it('adds a rendition and makes the title playable', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)

      const created = await harness.app.inject({
        method: 'POST',
        url: '/admin/movies',
        headers: auth(session.token),
        payload: { title: 'Needs A Source', status: 'PUBLISHED' },
      })
      const movieId = created.json().movie.id

      const beforeSource = await harness.app.inject({
        method: 'GET',
        url: '/watch/needs-a-source',
      })
      expect(beforeSource.statusCode).toBe(404)

      const video = await harness.app.inject({
        method: 'POST',
        url: `/admin/movies/${movieId}/videos`,
        headers: auth(session.token),
        payload: {
          quality: 'Q720',
          hlsUrl: 'https://cdn.test/new/master.m3u8',
          requiredPlan: 'FREE',
          subtitles: [{ language: 'en', label: 'English', url: 'https://cdn.test/en.vtt' }],
        },
      })
      expect(video.statusCode).toBe(201)

      const afterSource = await harness.app.inject({ method: 'GET', url: '/watch/needs-a-source' })
      expect(afterSource.statusCode).toBe(200)
      expect(afterSource.json().playback.subtitles).toHaveLength(1)
    })

    it('requires at least one source reference', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)
      const response = await harness.app.inject({
        method: 'POST',
        url: `/admin/movies/${fixtures.movies.published}/videos`,
        headers: auth(session.token),
        payload: { quality: 'Q720' },
      })
      expect(response.statusCode).toBe(400)
      expect(response.json().error.code).toBe('VIDEO_SOURCE_REQUIRED')
    })

    it('deactivating the last rendition makes the title unplayable', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)
      const videos = await harness.prisma.video.findMany({
        where: { movieId: fixtures.movies.long },
      })
      await harness.app.inject({
        method: 'PATCH',
        url: `/admin/movies/${fixtures.movies.long}/videos/${videos[0]!.id}`,
        headers: auth(session.token),
        payload: { isActive: false },
      })

      const response = await harness.app.inject({ method: 'GET', url: '/watch/test-long-film' })
      expect(response.statusCode).toBe(404)
    })
  })

  describe('advertising management', () => {
    it('creates, disables and deletes a placement', async () => {
      const session = await login(harness.app, fixtures.users.admin.email)

      const created = await harness.app.inject({
        method: 'POST',
        url: '/admin/placements',
        headers: auth(session.token),
        payload: {
          name: 'Sidebar banner',
          slug: 'sidebar-banner',
          type: 'BANNER',
          provider: 'mock',
          config: { label: 'Sponsored' },
        },
      })
      expect(created.statusCode).toBe(201)
      const placementId = created.json().placement.id

      const disabled = await harness.app.inject({
        method: 'PATCH',
        url: `/admin/placements/${placementId}`,
        headers: auth(session.token),
        payload: { enabled: false },
      })
      expect(disabled.json().placement.enabled).toBe(false)

      // A disabled placement must stop serving immediately.
      const slot = await harness.app.inject({
        method: 'GET',
        url: '/ads/sidebar-banner',
        headers: { 'x-consent': 'analytics=1,advertising=1', 'x-session-id': 'adm-session-01' },
      })
      expect(slot.json().reason).toBe('disabled')

      const removed = await harness.app.inject({
        method: 'DELETE',
        url: `/admin/placements/${placementId}`,
        headers: auth(session.token),
      })
      expect(removed.statusCode).toBe(200)
    })

    it('reports the funnel per placement', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)
      await harness.app.inject({
        method: 'POST',
        url: '/ads/events',
        headers: { 'x-consent': 'analytics=1,advertising=1', 'x-session-id': 'adm-session-02' },
        payload: {
          events: [
            { adId: 'a1', placementId: fixtures.placements.banner, eventType: 'AD_IMPRESSION' },
            { adId: 'a1', placementId: fixtures.placements.banner, eventType: 'AD_CLICK' },
          ],
        },
      })

      const response = await harness.app.inject({
        method: 'GET',
        url: '/admin/ad-stats?days=7',
        headers: auth(session.token),
      })
      expect(response.statusCode).toBe(200)
      const row = response.json().items.find(
        (item: { placement: { id: string } }) => item.placement.id === fixtures.placements.banner,
      )
      expect(row.impressions).toBe(1)
      expect(row.clicks).toBe(1)
      expect(row.ctr).toBe(100)
    })
  })

  describe('dashboard', () => {
    it('aggregates platform metrics with a complete date spine', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)
      const response = await harness.app.inject({
        method: 'GET',
        url: '/admin/dashboard?days=7',
        headers: auth(session.token),
      })
      expect(response.statusCode).toBe(200)
      const stats = response.json().stats
      expect(stats.users.total).toBe(4)
      expect(stats.users.premium).toBe(1)
      expect(stats.movies.published).toBe(4)
      expect(stats.movies.draft).toBe(1)
      expect(stats.timeline).toHaveLength(7)
      expect(stats.subscriptions.active).toBe(1)
    })
  })

  describe('genre management', () => {
    it('creates and renames a genre', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)
      const created = await harness.app.inject({
        method: 'POST',
        url: '/admin/genres',
        headers: auth(session.token),
        payload: { name: 'Documentary' },
      })
      expect(created.statusCode).toBe(201)
      expect(created.json().genre.slug).toBe('documentary')

      const renamed = await harness.app.inject({
        method: 'PATCH',
        url: `/admin/genres/${created.json().genre.id}`,
        headers: auth(session.token),
        payload: { name: 'Docs' },
      })
      expect(renamed.json().genre.name).toBe('Docs')
    })
  })
})
