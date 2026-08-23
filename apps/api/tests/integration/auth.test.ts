import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  auth,
  createHarness,
  eventually,
  login,
  reset,
  seedFixtures,
  TEST_PASSWORD,
  type SeedResult,
  type TestHarness,
} from '../helpers/app.js'

describe('authentication', () => {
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

  describe('registration', () => {
    it('creates an account and returns a session', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          email: 'New.User@Test.local',
          password: 'Str0ngPassword!',
          displayName: 'New User',
          acceptTerms: true,
        },
      })

      expect(response.statusCode).toBe(201)
      const body = response.json()
      // The email is normalised to lower case.
      expect(body.user.email).toBe('new.user@test.local')
      expect(body.user.role).toBe('USER')
      expect(body.user.isPremium).toBe(false)
      expect(body.tokens.accessToken).toBeTypeOf('string')
      // The refresh token must also be set as an httpOnly cookie.
      const cookie = response.cookies.find((entry) => entry.name === 'sb_refresh')
      expect(cookie?.httpOnly).toBe(true)
    })

    it('never stores the password in a recoverable form', async () => {
      await harness.app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: 'hash@test.local', password: 'Str0ngPassword!', acceptTerms: true },
      })
      const user = await harness.prisma.user.findUnique({ where: { email: 'hash@test.local' } })
      expect(user?.passwordHash).not.toContain('Str0ngPassword')
      expect(user?.passwordHash.startsWith('$argon2id$')).toBe(true)
    })

    it('rejects a weak password with field-level detail', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: 'weak@test.local', password: 'password', acceptTerms: true },
      })
      expect(response.statusCode).toBe(400)
      const body = response.json()
      expect(body.error.code).toBe('VALIDATION_ERROR')
      expect(body.error.details.some((detail: { path: string }) => detail.path === 'password')).toBe(true)
    })

    it('refuses registration without accepting the terms', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: 'terms@test.local', password: 'Str0ngPassword!' },
      })
      expect(response.statusCode).toBe(400)
    })

    it('rejects a duplicate email', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          email: fixtures.users.viewer.email,
          password: 'Str0ngPassword!',
          acceptTerms: true,
        },
      })
      expect(response.statusCode).toBe(409)
      expect(response.json().error.code).toBe('EMAIL_TAKEN')
    })
  })

  describe('login', () => {
    it('accepts valid credentials', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: fixtures.users.viewer.email, password: TEST_PASSWORD },
      })
      expect(response.statusCode).toBe(200)
      expect(response.json().user.id).toBe(fixtures.users.viewer.id)
    })

    it('rejects a wrong password without revealing which field failed', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: fixtures.users.viewer.email, password: 'WrongPassword1!' },
      })
      expect(response.statusCode).toBe(401)
      expect(response.json().error.code).toBe('INVALID_CREDENTIALS')
    })

    it('answers identically for an unknown account (no enumeration)', async () => {
      const unknown = await harness.app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'nobody@test.local', password: 'WrongPassword1!' },
      })
      expect(unknown.statusCode).toBe(401)
      expect(unknown.json().error.code).toBe('INVALID_CREDENTIALS')
    })

    it('refuses a deactivated account', async () => {
      await harness.prisma.user.update({
        where: { id: fixtures.users.viewer.id },
        data: { isActive: false },
      })
      const response = await harness.app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: fixtures.users.viewer.email, password: TEST_PASSWORD },
      })
      expect(response.statusCode).toBe(403)
      expect(response.json().error.code).toBe('ACCOUNT_DISABLED')
    })

    it('records a failed attempt in the audit log', async () => {
      await harness.app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: fixtures.users.viewer.email, password: 'WrongPassword1!' },
      })
      const entries = await eventually(
        () => harness.prisma.auditLog.findMany({ where: { action: 'auth.login_failed' } }),
        (rows) => rows.length > 0,
      )
      expect(entries.length).toBeGreaterThan(0)
      // Only a salted hash of the IP is retained.
      expect(entries[0]?.ipHash ?? '').not.toContain('.')
    })
  })

  describe('refresh token rotation', () => {
    it('issues a new token and invalidates the old one', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)

      const rotated = await harness.app.inject({
        method: 'POST',
        url: '/auth/refresh',
        payload: { refreshToken: session.refreshToken },
      })
      expect(rotated.statusCode).toBe(200)
      const next = rotated.json().tokens.refreshToken
      expect(next).not.toBe(session.refreshToken)

      // Replaying the rotated token must fail.
      const replay = await harness.app.inject({
        method: 'POST',
        url: '/auth/refresh',
        payload: { refreshToken: session.refreshToken },
      })
      expect(replay.statusCode).toBe(401)
      expect(replay.json().error.code).toBe('REFRESH_REUSED')
    })

    it('revokes the whole family when a rotated token is replayed', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const rotated = await harness.app.inject({
        method: 'POST',
        url: '/auth/refresh',
        payload: { refreshToken: session.refreshToken },
      })
      const live = rotated.json().tokens.refreshToken

      // Replay the old one — this is the theft signal.
      await harness.app.inject({
        method: 'POST',
        url: '/auth/refresh',
        payload: { refreshToken: session.refreshToken },
      })

      // The token that was still valid is now dead too.
      const afterBreach = await harness.app.inject({
        method: 'POST',
        url: '/auth/refresh',
        payload: { refreshToken: live },
      })
      expect(afterBreach.statusCode).toBe(401)
    })

    it('rejects an unknown refresh token', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/auth/refresh',
        payload: { refreshToken: 'x'.repeat(48) },
      })
      expect(response.statusCode).toBe(401)
    })

    it('stores only a hash of the refresh token', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const rows = await harness.prisma.refreshToken.findMany()
      expect(rows.length).toBeGreaterThan(0)
      for (const row of rows) expect(row.tokenHash).not.toBe(session.refreshToken)
    })
  })

  describe('session endpoints', () => {
    it('returns the current user', async () => {
      const session = await login(harness.app, fixtures.users.premium.email)
      const response = await harness.app.inject({
        method: 'GET',
        url: '/auth/me',
        headers: auth(session.token),
      })
      expect(response.statusCode).toBe(200)
      expect(response.json().user.isPremium).toBe(true)
    })

    it('requires a token', async () => {
      const response = await harness.app.inject({ method: 'GET', url: '/auth/me' })
      expect(response.statusCode).toBe(401)
    })

    it('logout revokes the refresh token', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const logout = await harness.app.inject({
        method: 'POST',
        url: '/auth/logout',
        payload: { refreshToken: session.refreshToken },
      })
      expect(logout.statusCode).toBe(200)

      const refresh = await harness.app.inject({
        method: 'POST',
        url: '/auth/refresh',
        payload: { refreshToken: session.refreshToken },
      })
      expect(refresh.statusCode).toBe(401)
    })

    it('changing the password revokes every session', async () => {
      const session = await login(harness.app, fixtures.users.viewer.email)
      const change = await harness.app.inject({
        method: 'POST',
        url: '/auth/change-password',
        headers: auth(session.token),
        payload: { currentPassword: TEST_PASSWORD, newPassword: 'BrandNewPass1!' },
      })
      expect(change.statusCode).toBe(200)

      const refresh = await harness.app.inject({
        method: 'POST',
        url: '/auth/refresh',
        payload: { refreshToken: session.refreshToken },
      })
      expect(refresh.statusCode).toBe(401)

      const relogin = await harness.app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: fixtures.users.viewer.email, password: 'BrandNewPass1!' },
      })
      expect(relogin.statusCode).toBe(200)
    })
  })

  describe('password recovery', () => {
    it('always answers success, and issues a token only for a real account', async () => {
      const unknown = await harness.app.inject({
        method: 'POST',
        url: '/auth/forgot-password',
        payload: { email: 'nobody@test.local' },
      })
      expect(unknown.statusCode).toBe(200)
      expect(await harness.prisma.passwordResetToken.count()).toBe(0)

      const known = await harness.app.inject({
        method: 'POST',
        url: '/auth/forgot-password',
        payload: { email: fixtures.users.viewer.email },
      })
      expect(known.statusCode).toBe(200)
      expect(await harness.prisma.passwordResetToken.count()).toBe(1)
    })

    it('rejects an invalid reset token', async () => {
      const response = await harness.app.inject({
        method: 'POST',
        url: '/auth/reset-password',
        payload: { token: 'y'.repeat(40), password: 'BrandNewPass1!' },
      })
      expect(response.statusCode).toBe(400)
      expect(response.json().error.code).toBe('RESET_TOKEN_INVALID')
    })
  })
})
