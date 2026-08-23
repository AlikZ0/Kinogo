/**
 * Development seed.
 *
 * Creates a complete, browsable catalogue plus users, subscriptions, watch
 * history, favourites, ad placements and ~2 weeks of telemetry so the admin
 * dashboard has real numbers to render.
 *
 * Run with: pnpm db:seed   (idempotent — safe to re-run)
 */
import { PrismaClient, type Prisma } from '@prisma/client'
import { Redis } from 'ioredis'
import { CACHE_KEYS } from '@streambox/config'
import { loadEnv } from '@streambox/config/env'
import { hashPassword } from '../src/lib/password.js'
import { slugify } from '../src/lib/slug.js'
import {
  DEMO_GENRES,
  DEMO_PLACEMENTS,
  DEMO_STREAMS,
  DEMO_TITLES,
  type DemoTitle,
} from './seed-data.js'

const prisma = new PrismaClient()
const env = loadEnv()
const API_URL = env.PUBLIC_API_URL.replace(/\/+$/, '')

/** Deterministic PRNG so re-seeding produces the same demo data. */
function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const random = mulberry32(20240823)
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!
const between = (min: number, max: number) => Math.floor(random() * (max - min + 1)) + min

function posterUrl(title: DemoTitle): string {
  const params = new URLSearchParams({ t: title.title, s: `${title.year}` })
  return `${API_URL}/placeholder/poster.svg?${params.toString()}`
}

function backdropUrl(title: DemoTitle): string {
  const params = new URLSearchParams({ t: title.title, s: title.description.slice(0, 38) })
  return `${API_URL}/placeholder/backdrop.svg?${params.toString()}`
}

function subtitleTracks(title: DemoTitle) {
  const build = (lang: 'en' | 'ru', label: string, isDefault: boolean) => ({
    language: lang,
    label,
    url: `${API_URL}/placeholder/subtitles.vtt?${new URLSearchParams({ t: title.title, lang }).toString()}`,
    default: isDefault,
  })
  return [build('en', 'English', true), build('ru', 'Русский', false)]
}

async function seedGenres() {
  const genres = new Map<string, string>()
  for (const [index, genre] of DEMO_GENRES.entries()) {
    const row = await prisma.genre.upsert({
      where: { slug: genre.slug },
      create: { ...genre, position: index },
      update: { name: genre.name, description: genre.description, position: index },
    })
    genres.set(genre.slug, row.id)
  }
  console.log(`  genres: ${genres.size}`)
  return genres
}

/** Four renditions per asset; 1080p is Premium-only. */
function renditions(stream: (typeof DEMO_STREAMS)[number], title: DemoTitle) {
  return [
    { quality: 'Q360' as const, requiredPlan: 'FREE' as const },
    { quality: 'Q480' as const, requiredPlan: 'FREE' as const },
    { quality: 'Q720' as const, requiredPlan: 'FREE' as const },
    { quality: 'Q1080' as const, requiredPlan: 'PREMIUM' as const },
  ].map((rendition) => ({
    ...rendition,
    provider: 'mock',
    externalId: `${stream.key}-${slugify(title.title)}-${rendition.quality.toLowerCase()}`,
    hlsUrl: stream.hls,
    playbackUrl: stream.progressive,
    language: title.language,
    subtitles: subtitleTracks(title) as unknown as Prisma.InputJsonValue,
    isActive: true,
  }))
}

async function seedCatalogue(genres: Map<string, string>) {
  let created = 0
  const movieIds: string[] = []

  for (const [index, title] of DEMO_TITLES.entries()) {
    const slug = slugify(title.title)
    const stream = DEMO_STREAMS[index % DEMO_STREAMS.length]!
    // Spread publication dates over the last ~2 years for the "new" row.
    const publishedAt = new Date(Date.now() - between(1, 720) * 86_400_000)

    const movie = await prisma.movie.upsert({
      where: { slug },
      update: {
        title: title.title,
        description: title.description,
        licenseNote: stream.licenseNote,
      },
      create: {
        slug,
        title: title.title,
        originalTitle: title.originalTitle ?? null,
        description: title.description,
        year: title.year,
        duration: title.duration,
        ageRating: title.ageRating,
        posterUrl: posterUrl(title),
        backdropUrl: backdropUrl(title),
        trailerUrl: stream.progressive,
        rating: title.rating,
        language: title.language,
        type: title.type,
        status: 'PUBLISHED',
        publishedAt,
        // Popularity is a ranking signal, not a real metric, in demo data.
        popularity: Number((random() * 90 + 10).toFixed(2)),
        viewCount: between(120, 25_000),
        licenseNote: stream.licenseNote,
        genres: {
          create: title.genres
            .map((slugName) => genres.get(slugName))
            .filter((id): id is string => Boolean(id))
            .map((genreId) => ({ genreId })),
        },
      },
    })
    movieIds.push(movie.id)

    const existingVideos = await prisma.video.count({ where: { movieId: movie.id } })
    if (existingVideos === 0) {
      if (title.type === 'SERIES' && title.seasons) {
        for (const [seasonIndex, episodeCount] of title.seasons.entries()) {
          const season = await prisma.season.create({
            data: {
              movieId: movie.id,
              number: seasonIndex + 1,
              title: `Season ${seasonIndex + 1}`,
            },
          })
          for (let episodeNumber = 1; episodeNumber <= episodeCount; episodeNumber++) {
            const episode = await prisma.episode.create({
              data: {
                seasonId: season.id,
                number: episodeNumber,
                title: `Episode ${episodeNumber}`,
                description: `${title.title} — season ${seasonIndex + 1}, episode ${episodeNumber}.`,
                duration: title.duration,
                thumbnailUrl: `${API_URL}/placeholder/backdrop.svg?${new URLSearchParams({
                  t: `${title.title} S${seasonIndex + 1}E${episodeNumber}`,
                }).toString()}`,
              },
            })
            await prisma.video.createMany({
              data: renditions(stream, title).map((rendition) => ({
                ...rendition,
                movieId: movie.id,
                episodeId: episode.id,
              })),
            })
          }
        }
      } else {
        await prisma.video.createMany({
          data: renditions(stream, title).map((rendition) => ({
            ...rendition,
            movieId: movie.id,
          })),
        })
      }
      created++
    }
  }

  console.log(`  titles: ${DEMO_TITLES.length} (${created} with fresh video assets)`)
  return movieIds
}

async function seedUsers() {
  const adminPassword = await hashPassword(env.SEED_ADMIN_PASSWORD)
  const userPassword = await hashPassword(env.SEED_USER_PASSWORD)

  const definitions = [
    { email: env.SEED_ADMIN_EMAIL, displayName: 'Platform Owner', role: 'SUPER_ADMIN' as const, hash: adminPassword },
    { email: 'manager@streambox.local', displayName: 'Catalogue Admin', role: 'ADMIN' as const, hash: adminPassword },
    { email: 'moderator@streambox.local', displayName: 'Content Moderator', role: 'MODERATOR' as const, hash: adminPassword },
    ...Array.from({ length: 7 }, (_, index) => ({
      email: `viewer${index + 1}@streambox.local`,
      displayName: `Viewer ${index + 1}`,
      role: 'USER' as const,
      hash: userPassword,
    })),
  ]

  const users = []
  for (const definition of definitions) {
    const user = await prisma.user.upsert({
      where: { email: definition.email },
      update: { role: definition.role, displayName: definition.displayName },
      create: {
        email: definition.email,
        passwordHash: definition.hash,
        displayName: definition.displayName,
        role: definition.role,
        emailVerified: true,
        termsAcceptedAt: new Date(),
      },
    })
    users.push(user)
  }
  console.log(`  users: ${users.length}`)
  return users
}

async function seedSubscriptions(users: Awaited<ReturnType<typeof seedUsers>>) {
  const viewers = users.filter((user) => user.role === 'USER')
  const plans: Array<{
    index: number
    status: 'ACTIVE' | 'CANCELED' | 'EXPIRED'
    days: number
    cancelAtPeriodEnd?: boolean
  }> = [
    { index: 0, status: 'ACTIVE', days: 22 },
    { index: 1, status: 'ACTIVE', days: 9 },
    { index: 2, status: 'ACTIVE', days: 4, cancelAtPeriodEnd: true },
    { index: 3, status: 'EXPIRED', days: -14 },
    { index: 4, status: 'CANCELED', days: -40 },
  ]

  let count = 0
  for (const plan of plans) {
    const user = viewers[plan.index]
    if (!user) continue
    const existing = await prisma.subscription.findFirst({ where: { userId: user.id } })
    if (existing) continue

    await prisma.subscription.create({
      data: {
        userId: user.id,
        plan: 'PREMIUM',
        status: plan.status,
        startedAt: new Date(Date.now() - Math.abs(plan.days + 30) * 86_400_000),
        expiresAt: new Date(Date.now() + plan.days * 86_400_000),
        cancelAtPeriodEnd: plan.cancelAtPeriodEnd ?? false,
        provider: 'mock',
        providerCustomerId: `mock_cus_${user.id.slice(0, 10)}`,
        providerSubscriptionId: `mock_sub_${user.id.slice(0, 10)}`,
        priceCents: 799,
        currency: 'USD',
      },
    })
    if (plan.status === 'ACTIVE') {
      await prisma.user.update({ where: { id: user.id }, data: { plan: 'PREMIUM' } })
    }
    count++
  }
  console.log(`  subscriptions: ${count}`)
}

async function seedActivity(
  users: Awaited<ReturnType<typeof seedUsers>>,
  movieIds: string[],
) {
  const viewers = users.filter((user) => user.role === 'USER')
  let history = 0
  let favorites = 0

  for (const user of viewers) {
    const watched = new Set<string>()
    for (let index = 0; index < between(4, 9); index++) {
      const movieId = pick(movieIds)
      if (watched.has(movieId)) continue
      watched.add(movieId)

      const movie = await prisma.movie.findUnique({
        where: { id: movieId },
        select: { duration: true },
      })
      const durationSeconds = (movie?.duration ?? 100) * 60
      const completed = random() > 0.65
      const progressSeconds = completed
        ? durationSeconds
        : Math.floor(durationSeconds * (0.05 + random() * 0.7))

      await prisma.watchHistory.upsert({
        where: { userId_movieId: { userId: user.id, movieId } },
        update: {},
        create: {
          userId: user.id,
          movieId,
          progressSeconds,
          durationSeconds,
          completed,
          updatedAt: new Date(Date.now() - between(0, 20) * 86_400_000),
        },
      })
      history++
    }

    for (let index = 0; index < between(2, 6); index++) {
      const movieId = pick(movieIds)
      const existing = await prisma.favorite.findUnique({
        where: { userId_movieId: { userId: user.id, movieId } },
      })
      if (existing) continue
      await prisma.favorite.create({ data: { userId: user.id, movieId } })
      favorites++
    }
  }

  console.log(`  watch history: ${history}, favourites: ${favorites}`)
}

async function seedPlacements() {
  const ids: Record<string, string> = {}
  for (const placement of DEMO_PLACEMENTS) {
    const row = await prisma.adPlacement.upsert({
      where: { slug: placement.slug },
      update: {
        name: placement.name,
        type: placement.type,
        provider: placement.provider,
        enabled: placement.enabled,
        config: placement.config as Prisma.InputJsonValue,
      },
      create: {
        name: placement.name,
        slug: placement.slug,
        type: placement.type,
        provider: placement.provider,
        enabled: placement.enabled,
        config: placement.config as Prisma.InputJsonValue,
      },
    })
    ids[placement.slug] = row.id
  }
  console.log(`  ad placements: ${Object.keys(ids).length}`)
  return ids
}

/**
 * Two weeks of telemetry. Numbers are shaped like a small real service so the
 * dashboard charts and CTR figures are meaningful while developing.
 */
async function seedTelemetry(
  users: Awaited<ReturnType<typeof seedUsers>>,
  movieIds: string[],
  placements: Record<string, string>,
) {
  const existing = await prisma.analyticsEvent.count()
  if (existing > 0) {
    console.log('  telemetry: already present, skipped')
    return
  }

  const viewers = users.filter((user) => user.role === 'USER')
  const analyticsRows: Prisma.AnalyticsEventCreateManyInput[] = []
  const adRows: Prisma.AdEventCreateManyInput[] = []
  const placementIds = Object.values(placements)

  for (let day = 13; day >= 0; day--) {
    const dayStart = Date.now() - day * 86_400_000
    const views = between(60, 220)

    for (let index = 0; index < views; index++) {
      const at = new Date(dayStart + between(0, 86_399) * 1000)
      const user = random() > 0.45 ? pick(viewers) : null
      const movieId = pick(movieIds)

      analyticsRows.push({
        type: 'movie_view',
        userId: user?.id ?? null,
        sessionHash: `seed${between(1, 400)}`,
        movieId,
        path: '/movie/demo',
        createdAt: at,
      })

      if (random() > 0.55) {
        analyticsRows.push({
          type: 'watch_start',
          userId: user?.id ?? null,
          sessionHash: `seed${between(1, 400)}`,
          movieId,
          createdAt: at,
        })
      }

      // Only free viewers are served ads.
      if (random() > 0.4) {
        const placementId = pick(placementIds)
        const adId = `seed_${day}_${index}`
        adRows.push({
          placementId,
          adId,
          eventType: 'AD_REQUEST',
          movieId,
          provider: 'mock',
          sessionHash: `seed${between(1, 400)}`,
          createdAt: at,
        })
        adRows.push({
          placementId,
          adId,
          eventType: 'AD_IMPRESSION',
          movieId,
          provider: 'mock',
          sessionHash: `seed${between(1, 400)}`,
          createdAt: at,
        })
        if (random() > 0.7) {
          adRows.push({
            placementId,
            adId,
            eventType: 'AD_COMPLETE',
            movieId,
            provider: 'mock',
            createdAt: at,
          })
        }
        if (random() > 0.85) {
          adRows.push({
            placementId,
            adId,
            eventType: 'AD_SKIP',
            movieId,
            provider: 'mock',
            createdAt: at,
          })
        }
        // ~1.8% CTR, which is a realistic display benchmark.
        if (random() > 0.982) {
          adRows.push({
            placementId,
            adId,
            eventType: 'AD_CLICK',
            movieId,
            provider: 'mock',
            createdAt: at,
          })
        }
      }
    }
  }

  // Chunked inserts keep the statement size reasonable.
  for (let index = 0; index < analyticsRows.length; index += 500) {
    await prisma.analyticsEvent.createMany({ data: analyticsRows.slice(index, index + 500) })
  }
  for (let index = 0; index < adRows.length; index += 500) {
    await prisma.adEvent.createMany({ data: adRows.slice(index, index + 500) })
  }

  console.log(`  telemetry: ${analyticsRows.length} analytics + ${adRows.length} ad events`)
}

/**
 * Drops the API's read caches.
 *
 * Without this, a freshly seeded database is served behind stale catalogue and
 * genre-count entries for as long as their TTL (up to an hour).
 */
async function invalidateCaches() {
  const redis = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 })
  try {
    await redis.connect()
    const prefixes = [...Object.values(CACHE_KEYS), 'cache:ads:placements']
    let removed = 0
    for (const prefix of prefixes) {
      let cursor = '0'
      do {
        const [next, keys] = await redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 250)
        cursor = next
        if (keys.length > 0) removed += await redis.del(...keys)
      } while (cursor !== '0')
    }
    console.log(`  caches: invalidated ${removed} key(s)`)
  } catch {
    console.log('  caches: Redis unreachable, skipped')
  } finally {
    redis.disconnect()
  }
}

async function main() {
  console.log('Seeding StreamBox demo data...')
  const genres = await seedGenres()
  const movieIds = await seedCatalogue(genres)
  const users = await seedUsers()
  await seedSubscriptions(users)
  await seedActivity(users, movieIds)
  const placements = await seedPlacements()
  await seedTelemetry(users, movieIds, placements)
  await invalidateCaches()

  console.log('\nDone. Sign in with:')
  console.log(`  owner:     ${env.SEED_ADMIN_EMAIL} / ${env.SEED_ADMIN_PASSWORD}`)
  console.log(`  admin:     manager@streambox.local / ${env.SEED_ADMIN_PASSWORD}`)
  console.log(`  moderator: moderator@streambox.local / ${env.SEED_ADMIN_PASSWORD}`)
  console.log(`  viewer:    viewer1@streambox.local / ${env.SEED_USER_PASSWORD} (Premium)`)
  console.log(`  viewer:    viewer6@streambox.local / ${env.SEED_USER_PASSWORD} (Free)`)
}

main()
  .catch((error) => {
    console.error('Seed failed:', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
