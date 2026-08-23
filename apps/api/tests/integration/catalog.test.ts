import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  createHarness,
  reset,
  seedFixtures,
  type SeedResult,
  type TestHarness,
} from '../helpers/app.js'

describe('catalogue and search', () => {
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

  describe('GET /movies', () => {
    it('returns only published titles', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/movies' })
      expect(response.statusCode).toBe(200)
      const body = response.json()
      const slugs = body.items.map((item: { slug: string }) => item.slug)
      expect(slugs).toContain('test-published')
      expect(slugs).not.toContain('test-draft')
    })

    it('paginates with accurate metadata', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/movies?page=1&perPage=1' })
      const body = response.json()
      expect(body.items).toHaveLength(1)
      expect(body.meta.perPage).toBe(1)
      expect(body.meta.total).toBe(4)
      expect(body.meta.totalPages).toBe(4)
      expect(body.meta.hasNext).toBe(true)
    })

    it('filters by genre slug', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/movies?genre=sci-fi' })
      const slugs = response.json().items.map((item: { slug: string }) => item.slug)
      expect(slugs).toEqual(['test-premium-only'])
    })

    it('filters by year range and minimum rating', async () => {
      const byYear = await harness.app.inject({
        method: 'GET',
        url: '/movies?yearFrom=2024&yearTo=2024',
      })
      expect(byYear.json().items.map((item: { slug: string }) => item.slug)).toEqual([
        'test-published',
      ])

      const byRating = await harness.app.inject({ method: 'GET', url: '/movies?ratingFrom=8' })
      expect(byRating.json().items).toHaveLength(1)
    })

    it('sorts alphabetically when asked', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/movies?sort=alphabetical' })
      const titles = response.json().items.map((item: { title: string }) => item.title)
      expect(titles).toEqual([...titles].sort())
    })

    it('rejects an out-of-range page size', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/movies?perPage=5000' })
      expect(response.statusCode).toBe(400)
      expect(response.json().error.code).toBe('VALIDATION_ERROR')
    })
  })

  describe('GET /movies/:id', () => {
    it('resolves by slug and by id', async () => {
      const bySlug = await harness.app.inject({ method: 'GET', url: '/movies/test-published' })
      const byId = await harness.app.inject({ method: 'GET', url: `/movies/${fixtures.movies.published}` })
      expect(bySlug.statusCode).toBe(200)
      expect(byId.statusCode).toBe(200)
      expect(bySlug.json().movie.id).toBe(byId.json().movie.id)
    })

    it('exposes the licence note and genre list', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/movies/test-published' })
      const movie = response.json().movie
      expect(movie.licenseNote).toBe('Test licence note.')
      expect(movie.genres.map((genre: { slug: string }) => genre.slug)).toEqual(['drama'])
    })

    it('404s for a draft title', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/movies/test-draft' })
      expect(response.statusCode).toBe(404)
    })

    it('increments the view counter', async () => {
      const before = await harness.prisma.movie.findUnique({
        where: { id: fixtures.movies.published },
        select: { viewCount: true },
      })
      await harness.app.inject({ method: 'GET', url: '/movies/test-published' })
      const after = await harness.prisma.movie.findUnique({
        where: { id: fixtures.movies.published },
        select: { viewCount: true },
      })
      expect(after!.viewCount).toBe(before!.viewCount + 1)
    })

    it('serves a cached response consistently (no Date deserialisation bug)', async () => {
      const first = await harness.app.inject({ method: 'GET', url: '/movies/test-published' })
      const second = await harness.app.inject({ method: 'GET', url: '/movies/test-published' })
      expect(first.statusCode).toBe(200)
      expect(second.statusCode).toBe(200)
      expect(second.json().movie.createdAt).toBe(first.json().movie.createdAt)
    })
  })

  describe('related titles', () => {
    it('prefers titles sharing a genre and excludes itself', async () => {
      const response = await harness.app.inject({
        method: 'GET',
        url: '/movies/test-published/related',
      })
      expect(response.statusCode).toBe(200)
      const ids = response.json().items.map((item: { id: string }) => item.id)
      expect(ids).not.toContain(fixtures.movies.published)
      expect(ids).toContain(fixtures.movies.long)
    })
  })

  describe('GET /genres', () => {
    it('counts only published titles', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/genres' })
      const genres = response.json().items as Array<{ slug: string; movieCount: number }>
      expect(genres.find((genre) => genre.slug === 'drama')?.movieCount).toBe(3)
      // Sci-Fi has one published and one draft title.
      expect(genres.find((genre) => genre.slug === 'sci-fi')?.movieCount).toBe(1)
    })
  })

  describe('GET /search', () => {
    it('matches on the title', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/search?q=Published' })
      expect(response.statusCode).toBe(200)
      expect(response.json().meta.total).toBe(1)
    })

    it('matches on a genre name', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/search?q=drama' })
      expect(response.json().meta.total).toBe(3)
    })

    it('matches a four-digit year', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/search?q=2024' })
      expect(response.json().meta.total).toBeGreaterThanOrEqual(1)
    })

    it('never returns unpublished titles', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/search?q=Draft' })
      expect(response.json().meta.total).toBe(0)
    })

    it('requires a minimum query length', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/search?q=a' })
      expect(response.statusCode).toBe(400)
    })

    it('autocompletes with a compact payload', async () => {
      const response = await harness.app.inject({
        method: 'GET',
        url: '/search/autocomplete?q=test',
      })
      expect(response.statusCode).toBe(200)
      const items = response.json().items
      expect(items.length).toBeGreaterThan(0)
      expect(Object.keys(items[0]).sort()).toEqual(
        ['id', 'posterUrl', 'slug', 'title', 'type', 'year'].sort(),
      )
    })
  })

  describe('GET /home', () => {
    it('returns every row the landing page needs', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/home' })
      expect(response.statusCode).toBe(200)
      const body = response.json()
      for (const key of [
        'hero',
        'continueWatching',
        'trending',
        'popular',
        'newReleases',
        'topRated',
        'recommended',
        'genres',
        'genreRails',
      ]) {
        expect(body).toHaveProperty(key)
      }
      expect(body.hero?.backdropUrl).toBeTruthy()
      expect(body.continueWatching).toEqual([])
    })
  })
})
