import type { PrismaClient } from '@prisma/client'
import type { Redis } from 'ioredis'
import { loadEnv, type Env } from '@streambox/config/env'
import { Cache } from './lib/cache.js'
import { createRedis } from './lib/redis.js'
import { getPrisma } from './lib/prisma.js'
import { createVideoProvider, type VideoProvider } from './providers/video/index.js'
import { createAdProviders, defaultAdProviderName, type AdProvider } from './providers/ads/index.js'
import { createPaymentProvider, type PaymentProvider } from './providers/payment/index.js'
import {
  createAnalyticsProvider,
  type AnalyticsProvider,
} from './providers/analytics/index.js'
import { createStorageProvider, type StorageProvider } from './providers/storage/index.js'
import { createMailProvider, type MailProvider } from './providers/mail/index.js'
import { AuthService } from './services/AuthService.js'
import { MovieService } from './services/MovieService.js'
import { WatchService } from './services/WatchService.js'
import { FavoriteService } from './services/FavoriteService.js'
import { RecommendationService } from './services/RecommendationService.js'
import { AdService } from './services/AdService.js'
import { SubscriptionService } from './services/SubscriptionService.js'
import { AnalyticsService } from './services/AnalyticsService.js'
import { ConsentService } from './services/ConsentService.js'
import { AuditService } from './services/AuditService.js'
import { AdminService } from './services/AdminService.js'

export interface Providers {
  video: VideoProvider
  ads: Map<string, AdProvider>
  defaultAdProvider: string
  payment: PaymentProvider
  analytics: AnalyticsProvider
  storage: StorageProvider
  mail: MailProvider
}

export interface Services {
  auth: AuthService
  movies: MovieService
  watch: WatchService
  favorites: FavoriteService
  recommendations: RecommendationService
  ads: AdService
  subscriptions: SubscriptionService
  analytics: AnalyticsService
  consent: ConsentService
  audit: AuditService
  admin: AdminService
}

export interface AppContext {
  env: Env
  prisma: PrismaClient
  redis: Redis
  cache: Cache
  providers: Providers
  services: Services
}

export interface ContextOptions {
  env?: Env
  prisma?: PrismaClient
  logger?: {
    warn: (payload: unknown, message?: string) => void
    info: (payload: unknown, message?: string) => void
    error: (payload: unknown, message?: string) => void
  }
}

/**
 * Builds the whole dependency graph once per process.
 *
 * Everything downstream (routes, services) receives providers through this
 * container, which is what makes swapping an external service a config change.
 */
export function createContext(options: ContextOptions = {}): AppContext {
  const env = options.env ?? loadEnv()
  const log = options.logger ?? {
    warn: () => {},
    info: () => {},
    error: () => {},
  }

  const prisma = options.prisma ?? getPrisma(env.LOG_LEVEL === 'trace')
  const redis = createRedis(env.REDIS_URL, (error) =>
    log.warn({ err: error.message }, 'redis connection error'),
  )
  const cache = new Cache(redis, (message, error) => log.warn({ err: String(error) }, message))

  const providers: Providers = {
    video: createVideoProvider(env),
    ads: createAdProviders(env),
    defaultAdProvider: defaultAdProviderName(env),
    payment: createPaymentProvider(env, redis),
    analytics: createAnalyticsProvider(env, prisma, {
      log: (event) => log.info({ analytics: event }, 'analytics event'),
      onError: (error) => log.error({ err: String(error) }, 'analytics write failed'),
    }),
    storage: createStorageProvider(env),
    mail: createMailProvider(env, (message) =>
      log.info({ mail: { to: message.to, subject: message.subject, text: message.text } }, 'outgoing mail'),
    ),
  }

  const audit = new AuditService(prisma, (error) =>
    log.error({ err: String(error) }, 'audit write failed'),
  )
  const analytics = new AnalyticsService(providers.analytics, env)
  const consent = new ConsentService(prisma, env)
  const movies = new MovieService(prisma, cache, env)
  const recommendations = new RecommendationService(prisma, cache, movies)
  const subscriptions = new SubscriptionService(prisma, providers.payment, env, audit)
  const watch = new WatchService(prisma, providers.video, cache, env, analytics)
  const favorites = new FavoriteService(prisma, movies, analytics)
  const ads = new AdService(prisma, cache, providers.ads, env, providers.defaultAdProvider)
  const auth = new AuthService(prisma, providers.mail, env, audit)
  const admin = new AdminService(prisma, cache, audit)

  const services: Services = {
    auth,
    movies,
    watch,
    favorites,
    recommendations,
    ads,
    subscriptions,
    analytics,
    consent,
    audit,
    admin,
  }

  return { env, prisma, redis, cache, providers, services }
}
