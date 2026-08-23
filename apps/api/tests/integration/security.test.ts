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

describe('security controls', () => {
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

  describe('headers', () => {
    it('sets the standard hardening headers', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/health' })
      expect(response.headers['x-content-type-options']).toBe('nosniff')
      expect(response.headers['x-frame-options']).toBe('SAMEORIGIN')
      expect(response.headers['referrer-policy']).toBe('strict-origin-when-cross-origin')
      expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'")
    })

    it('echoes a request id for correlation', async () => {
      const response = await harness.app.inject({
        method: 'GET',
        url: '/health',
        headers: { 'x-request-id': 'trace-me-123' },
      })
      expect(response.headers['x-request-id']).toBe('trace-me-123')
    })
  })

  describe('CORS', () => {
    it('allows a configured origin', async () => {
      const response = await harness.app.inject({
        method: 'GET',
        url: '/genres',
        headers: { origin: 'http://localhost:3000' },
      })
      expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3000')
      expect(response.headers['access-control-allow-credentials']).toBe('true')
    })

    it('refuses an unknown origin', async () => {
      const response = await harness.app.inject({
        method: 'GET',
        url: '/genres',
        headers: { origin: 'https://evil.example' },
      })
      expect(response.headers['access-control-allow-origin']).toBeUndefined()
    })
  })

  describe('CSRF', () => {
    it('refuses a cookie-only state change without the double-submit token', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const response = await harness.app.inject({
        method: 'POST',
        url: '/auth/refresh',
        headers: { cookie: `sb_refresh=${session.refreshToken}` },
      })
      expect(response.statusCode).toBe(403)
      expect(response.json().error.code).toBe('CSRF_TOKEN_INVALID')
    })

    it('refuses a mismatched token', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const response = await harness.app.inject({
        method: 'POST',
        url: '/auth/refresh',
        headers: {
          cookie: `sb_refresh=${session.refreshToken}; sb_csrf=aaaaaaaaaaaa`,
          'x-csrf-token': 'bbbbbbbbbbbb',
        },
      })
      expect(response.statusCode).toBe(403)
    })

    it('accepts a matching double-submit pair', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const response = await harness.app.inject({
        method: 'POST',
        url: '/auth/refresh',
        headers: {
          cookie: `sb_refresh=${session.refreshToken}; sb_csrf=matching-token`,
          'x-csrf-token': 'matching-token',
        },
      })
      expect(response.statusCode).toBe(200)
    })

    it('does not require the token for bearer-authenticated calls', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const response = await harness.app.inject({
        method: 'POST',
        url: '/auth/logout',
        headers: auth(session.token),
        payload: { refreshToken: session.refreshToken },
      })
      expect(response.statusCode).toBe(200)
    })
  })

  describe('input handling', () => {
    it('is unaffected by SQL metacharacters in a search term', async () => {
      const response = await harness.app.inject({
        method: 'GET',
        url: `/search?q=${encodeURIComponent("'; DROP TABLE \"Movie\"; --")}`,
      })
      expect(response.statusCode).toBe(200)
      expect(response.json().meta.total).toBe(0)
      // The table is still there.
      expect(await harness.prisma.movie.count()).toBeGreaterThan(0)
    })

    it('stores markup verbatim rather than executing or stripping it silently', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)
      const payload = '<script>alert(1)</script>'
      const created = await harness.app.inject({
        method: 'POST',
        url: '/admin/movies',
        headers: auth(session.token),
        payload: { title: `XSS ${payload}`, status: 'PUBLISHED' },
      })
      expect(created.statusCode).toBe(201)

      // The API is a JSON API: escaping belongs to the renderer, and the
      // frontend interpolates as text, never as HTML.
      const stored = created.json().movie
      expect(stored.title).toContain(payload)
      expect(stored.slug).toBe('xss-script-alert-1-script')
    })

    it('strips control characters from free text', async () => {
      const session = await login(harness.app, fixtures.users.moderator.email)
      const response = await harness.app.inject({
        method: 'POST',
        url: '/admin/movies',
        headers: auth(session.token),
        payload: { title: `Bell${String.fromCharCode(7)}Title` },
      })
      expect(response.json().movie.title).toBe('BellTitle')
    })

    it('rejects an oversized body', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/analytics/events',
        payload: { type: 'page_view', path: 'x'.repeat(2_000_000) },
      })
      expect(response.statusCode).toBeGreaterThanOrEqual(400)
    })

    it('answers 404 with the standard error envelope for an unknown route', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/nope' })
      expect(response.statusCode).toBe(404)
      expect(response.json().error.code).toBe('ROUTE_NOT_FOUND')
      expect(response.json().error.errorId).toBeTruthy()
    })

    it('never leaks a stack trace in production mode', async () => {
      const prodHarness = await createHarness({
        NODE_ENV: 'production',
        JWT_SECRET: 'production-grade-secret-value-abcdefghijklmnop',
        JWT_REFRESH_SECRET: 'production-grade-refresh-secret-abcdefghijklmn',
        COOKIE_SECRET: 'production-grade-cookie-secret-abcdefghijklmnop',
        VIDEO_SIGNING_KEY: 'production-grade-video-signing-key-abcdefghij',
      })
      try {
        const response = await prodHarness.app.inject({ method: 'GET', url: '/nope' })
        expect(JSON.stringify(response.json())).not.toContain('stack')
      } finally {
        await prodHarness.close()
      }
    })
  })

  describe('rate limiting', () => {
    it('answers 429 with the standard envelope once the window is exhausted', async () => {
      const limited = await createHarness({ RATE_LIMIT_MAX: '3', AUTH_RATE_LIMIT_MAX: '2' })
      try {
        const attempt = () =>
          limited.app.inject({
            method: 'POST',
            url: '/auth/login',
            payload: { email: 'nobody@test.local', password: 'WrongPassword1!' },
          })

        const statuses: number[] = []
        for (let index = 0; index < 5; index++) statuses.push((await attempt()).statusCode)

        expect(statuses.filter((status) => status === 429).length).toBeGreaterThan(0)
        const last = await attempt()
        expect(last.statusCode).toBe(429)
        expect(last.json().error.code).toBe('RATE_LIMITED')
      } finally {
        await limited.close()
      }
    })

    it('exempts the health endpoints so probes are never throttled', async () => {
      const limited = await createHarness({ RATE_LIMIT_MAX: '1' })
      try {
        for (let index = 0; index < 5; index++) {
          const response = await limited.app.inject({ method: 'GET', url: '/health' })
          expect(response.statusCode).toBe(200)
        }
      } finally {
        await limited.close()
      }
    })
  })

  describe('playback URL protection', () => {
    it('signs relative CDN paths with an expiry, and never exposes the key', async () => {
      const cdnHarness = await createHarness({ VIDEO_CDN_BASE_URL: 'https://cdn.example/vod' })
      try {
        await cdnHarness.prisma.video.updateMany({
          where: { movieId: fixtures.movies.long },
          data: { hlsUrl: '/long/master.m3u8' },
        })

        const response = await cdnHarness.app.inject({
          method: 'GET',
          url: '/watch/test-long-film',
        })
        const url = new URL(response.json().playback.hlsUrl)
        expect(url.origin).toBe('https://cdn.example')
        expect(url.pathname).toBe('/vod/long/master.m3u8')
        // nginx `secure_link` format: base64url md5, no padding.
        expect(url.searchParams.get('md5')).toMatch(/^[A-Za-z0-9_-]{22}$/)
        expect(Number(url.searchParams.get('expires'))).toBeGreaterThan(Date.now() / 1000)
        expect(response.body).not.toContain('test-video-signing-key')
      } finally {
        await cdnHarness.close()
      }
    })
  })
})
