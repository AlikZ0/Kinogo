import type { FastifyInstance } from 'fastify'
import { PrismaClient } from '@prisma/client'
import { loadEnv, resetEnvCache } from '@streambox/config/env'
import { buildApp } from '../../src/app.js'
import { createContext, type AppContext } from '../../src/context.js'
import { hashPassword } from '../../src/lib/password.js'
import { testDatabaseUrl } from '../globalSetup.js'

export interface TestHarness {
  app: FastifyInstance
  ctx: AppContext
  prisma: PrismaClient
  close(): Promise<void>
}

/** Test Redis database index — kept separate from development data. */
const TEST_REDIS_DB = 15

export function testRedisUrl(): string {
  const url = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379')
  url.pathname = `/${TEST_REDIS_DB}`
  return url.toString()
}

let prisma: PrismaClient | null = null

function getClient(): PrismaClient {
  prisma ??= new PrismaClient({ datasources: { db: { url: testDatabaseUrl() } } })
  return prisma
}

/** Boots the real application against the test schema. */
export async function createHarness(overrides: Record<string, string> = {}): Promise<TestHarness> {
  resetEnvCache()
  const env = loadEnv({
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL: testDatabaseUrl(),
    LOG_LEVEL: 'silent',
    // Deterministic secrets so tokens are stable inside a run.
    JWT_SECRET: 'test-access-secret-0123456789abcdef',
    JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789abcdef',
    COOKIE_SECRET: 'test-cookie-secret-0123456789abcdef',
    VIDEO_SIGNING_KEY: 'test-video-signing-key-0123456789',
    ANALYTICS_PROVIDER: 'noop',
    // Redis database 15 is reserved for tests, so the suite can FLUSHDB
    // between cases without touching a developer's cache.
    REDIS_URL: testRedisUrl(),
    // The suite exercises behaviour, not throttling; the rate-limit test
    // lowers these on its own harness.
    RATE_LIMIT_MAX: '100000',
    AUTH_RATE_LIMIT_MAX: '100000',
    MAIL_PROVIDER: 'console',
    ...overrides,
  } as NodeJS.ProcessEnv)

  const client = getClient()
  const ctx = createContext({ env, prisma: client })
  const app = await buildApp({ context: ctx })
  await app.ready()

  return {
    app,
    ctx,
    prisma: client,
    async close() {
      await app.close()
    },
  }
}

/** Order matters: children before parents. */
const TABLES = [
  'AdEvent',
  'AnalyticsEvent',
  'ConsentRecord',
  'AuditLog',
  'RefreshToken',
  'PasswordResetToken',
  'EmailVerificationToken',
  'WatchHistory',
  'Favorite',
  'Subscription',
  'Video',
  'Episode',
  'Season',
  'MovieGenre',
  'AdPlacement',
  'Movie',
  'Genre',
  'User',
]

export async function resetDatabase(): Promise<void> {
  const client = getClient()
  await client.$executeRawUnsafe(
    `TRUNCATE TABLE ${TABLES.map((table) => `"streambox_test"."${table}"`).join(', ')} CASCADE`,
  )
}

/**
 * Full reset between test cases.
 *
 * Truncating alone is not enough: Redis still holds cached DTOs and ad
 * frequency counters keyed by slug or session, which would leak the previous
 * fixture set into the next test.
 */
export async function reset(harness: TestHarness): Promise<void> {
  await resetDatabase()
  try {
    await harness.ctx.redis.flushdb()
  } catch {
    // Redis is optional; without it there is no cache to clear.
  }
}

export interface SeedResult {
  users: {
    viewer: { id: string; email: string; password: string }
    premium: { id: string; email: string; password: string }
    moderator: { id: string; email: string; password: string }
    admin: { id: string; email: string; password: string }
  }
  genres: { drama: string; scifi: string }
  movies: {
    published: string
    publishedSlug: string
    draft: string
    premiumOnly: string
    long: string
    short: string
  }
  placements: { banner: string; preroll: string; midroll: string }
}

const PASSWORD = 'TestPassw0rd!'

/** Minimal but realistic fixture set shared by the integration tests. */
export async function seedFixtures(): Promise<SeedResult> {
  const client = getClient()
  const hash = await hashPassword(PASSWORD)

  const mkUser = (email: string, role: 'USER' | 'MODERATOR' | 'ADMIN' | 'SUPER_ADMIN') =>
    client.user.create({
      data: { email, passwordHash: hash, role, emailVerified: true, displayName: email.split('@')[0] },
    })

  const [viewer, premium, moderator, admin] = await Promise.all([
    mkUser('viewer@test.local', 'USER'),
    mkUser('premium@test.local', 'USER'),
    mkUser('moderator@test.local', 'MODERATOR'),
    mkUser('admin@test.local', 'ADMIN'),
  ])

  await client.subscription.create({
    data: {
      userId: premium.id,
      plan: 'PREMIUM',
      status: 'ACTIVE',
      startedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
      provider: 'mock',
      priceCents: 799,
    },
  })
  await client.user.update({ where: { id: premium.id }, data: { plan: 'PREMIUM' } })

  const drama = await client.genre.create({ data: { name: 'Drama', slug: 'drama', position: 0 } })
  const scifi = await client.genre.create({ data: { name: 'Sci-Fi', slug: 'sci-fi', position: 1 } })

  const published = await client.movie.create({
    data: {
      slug: 'test-published',
      title: 'Test Published',
      description: 'A published test title.',
      year: 2024,
      duration: 100,
      rating: 8.2,
      ageRating: 'PG13',
      language: 'en',
      status: 'PUBLISHED',
      publishedAt: new Date(),
      popularity: 50,
      viewCount: 100,
      posterUrl: 'https://cdn.test/poster.svg',
      backdropUrl: 'https://cdn.test/backdrop.svg',
      licenseNote: 'Test licence note.',
      genres: { create: [{ genreId: drama.id }] },
      videos: {
        create: [
          { quality: 'Q480', hlsUrl: 'https://cdn.test/480/master.m3u8', requiredPlan: 'FREE' },
          { quality: 'Q720', hlsUrl: 'https://cdn.test/720/master.m3u8', requiredPlan: 'FREE' },
          { quality: 'Q1080', hlsUrl: 'https://cdn.test/1080/master.m3u8', requiredPlan: 'PREMIUM' },
        ],
      },
    },
  })

  const draft = await client.movie.create({
    data: {
      slug: 'test-draft',
      title: 'Test Draft',
      status: 'DRAFT',
      year: 2025,
      genres: { create: [{ genreId: scifi.id }] },
    },
  })

  const premiumOnly = await client.movie.create({
    data: {
      slug: 'test-premium-only',
      title: 'Test Premium Only',
      status: 'PUBLISHED',
      publishedAt: new Date(),
      duration: 90,
      popularity: 10,
      genres: { create: [{ genreId: scifi.id }] },
      videos: {
        create: [
          { quality: 'Q1080', hlsUrl: 'https://cdn.test/premium/master.m3u8', requiredPlan: 'PREMIUM' },
        ],
      },
    },
  })

  // Long enough to qualify for mid-roll breaks (duration in minutes).
  const long = await client.movie.create({
    data: {
      slug: 'test-long-film',
      title: 'Test Long Film',
      status: 'PUBLISHED',
      publishedAt: new Date(),
      duration: 150,
      popularity: 20,
      genres: { create: [{ genreId: drama.id }] },
      videos: {
        create: [{ quality: 'Q720', hlsUrl: 'https://cdn.test/long/master.m3u8', requiredPlan: 'FREE' }],
      },
    },
  })

  // Below MIDROLL_MIN_DURATION_SECONDS, so no mid-roll may be planned for it.
  const short = await client.movie.create({
    data: {
      slug: 'test-short-film',
      title: 'Test Short Film',
      status: 'PUBLISHED',
      publishedAt: new Date(),
      duration: 22,
      popularity: 5,
      genres: { create: [{ genreId: drama.id }] },
      videos: {
        create: [{ quality: 'Q720', hlsUrl: 'https://cdn.test/short/master.m3u8', requiredPlan: 'FREE' }],
      },
    },
  })

  const banner = await client.adPlacement.create({
    data: { name: 'Home banner', slug: 'home-banner', type: 'BANNER', provider: 'mock' },
  })
  const preroll = await client.adPlacement.create({
    data: { name: 'Pre-roll', slug: 'video-preroll', type: 'PREROLL', provider: 'mock' },
  })
  const midroll = await client.adPlacement.create({
    data: { name: 'Mid-roll', slug: 'video-midroll', type: 'MIDROLL', provider: 'mock' },
  })

  return {
    users: {
      viewer: { id: viewer.id, email: viewer.email, password: PASSWORD },
      premium: { id: premium.id, email: premium.email, password: PASSWORD },
      moderator: { id: moderator.id, email: moderator.email, password: PASSWORD },
      admin: { id: admin.id, email: admin.email, password: PASSWORD },
    },
    genres: { drama: drama.id, scifi: scifi.id },
    movies: {
      published: published.id,
      publishedSlug: published.slug,
      draft: draft.id,
      premiumOnly: premiumOnly.id,
      long: long.id,
      short: short.id,
    },
    placements: { banner: banner.id, preroll: preroll.id, midroll: midroll.id },
  }
}

/** Logs in and returns the access token plus the refresh cookie. */
export async function login(
  app: FastifyInstance,
  email: string,
  password = PASSWORD,
): Promise<{ token: string; refreshToken: string; cookies: string }> {
  const response = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { email, password },
  })
  if (response.statusCode !== 200) {
    throw new Error(`login failed for ${email}: ${response.statusCode} ${response.body}`)
  }
  const body = response.json() as {
    tokens: { accessToken: string; refreshToken: string }
  }
  const cookies = (response.cookies as Array<{ name: string; value: string }>)
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join('; ')
  return { token: body.tokens.accessToken, refreshToken: body.tokens.refreshToken, cookies }
}

export const auth = (token: string) => ({ authorization: `Bearer ${token}` })

/** Headers granting both consent categories, as the browser would send them. */
export const consented = (sessionId = 'test-session-000001') => ({
  'x-consent': 'analytics=1,advertising=1',
  'x-session-id': sessionId,
})

export const TEST_PASSWORD = PASSWORD

/**
 * Retries an assertion until it passes.
 *
 * Audit and analytics writes are deliberately fire-and-forget so they can never
 * slow down or fail the request that triggered them; tests therefore have to
 * wait for them rather than assume they landed synchronously.
 */
export async function eventually<T>(
  probe: () => Promise<T>,
  predicate: (value: T) => boolean,
  { timeoutMs = 2000, intervalMs = 25 } = {},
): Promise<T> {
  const deadline = Date.now() + timeoutMs
  let last = await probe()
  while (!predicate(last)) {
    if (Date.now() > deadline) return last
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
    last = await probe()
  }
  return last
}
