import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import Fastify, { type FastifyInstance } from 'fastify'
import multipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import type { AppContext } from './context.js'
import contextPlugin from './plugins/context.js'
import loggingPlugin from './plugins/logging.js'
import securityPlugin from './plugins/security.js'
import identityPlugin from './plugins/identity.js'
import authPlugin from './plugins/auth.js'
import errorsPlugin from './plugins/errors.js'
import healthRoutes from './modules/health.routes.js'
import authRoutes from './modules/auth.routes.js'
import homeRoutes from './modules/home.routes.js'
import movieRoutes from './modules/movies.routes.js'
import genreRoutes from './modules/genres.routes.js'
import searchRoutes from './modules/search.routes.js'
import watchRoutes from './modules/watch.routes.js'
import libraryRoutes from './modules/library.routes.js'
import recommendationRoutes from './modules/recommendations.routes.js'
import adRoutes, { consentRoutes } from './modules/ads.routes.js'
import analyticsRoutes from './modules/analytics.routes.js'
import subscriptionRoutes from './modules/subscription.routes.js'
import placeholderRoutes from './modules/placeholder.routes.js'
import adminRoutes from './modules/admin/index.js'

export interface BuildOptions {
  context?: AppContext
}

/**
 * Assembles the API. Kept separate from `server.ts` so tests can build an
 * instance with an injected context and no listening socket.
 */
export async function buildApp(options: BuildOptions = {}): Promise<FastifyInstance> {
  const env = options.context?.env

  const app = Fastify({
    trustProxy: true,
    bodyLimit: 1_048_576,
    disableRequestLogging: true,
    genReqId: () => cryptoRandomId(),
    logger: {
      level: env?.LOG_LEVEL ?? process.env.LOG_LEVEL ?? 'info',
      ...(process.env.NODE_ENV !== 'production'
        ? {
            transport: {
              target: 'pino-pretty',
              options: { colorize: true, translateTime: 'HH:MM:ss.l', ignore: 'pid,hostname' },
            },
          }
        : {}),
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'res.headers["set-cookie"]',
          'body.password',
          'body.currentPassword',
          'body.newPassword',
          'body.token',
          'body.refreshToken',
        ],
        censor: '[redacted]',
      },
    },
  })

  /**
   * Keep the raw JSON body available: payment webhook signatures are computed
   * over the exact bytes the provider sent.
   */
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    (request, body, done) => {
      ;(request as { rawBody?: string }).rawBody = body as string
      if (!body || (body as string).length === 0) return done(null, {})
      try {
        done(null, JSON.parse(body as string))
      } catch (error) {
        const failure = error as Error & { statusCode?: number }
        failure.statusCode = 400
        done(failure, undefined)
      }
    },
  )

  await app.register(contextPlugin, { context: options.context })
  await app.register(loggingPlugin)
  await app.register(securityPlugin)
  await app.register(identityPlugin)
  await app.register(authPlugin)
  await app.register(errorsPlugin)

  await app.register(multipart, {
    limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 10 },
  })

  // Development convenience: serve locally stored uploads. In production Nginx
  // (or a CDN) fronts this path and Node never touches it.
  if (app.ctx.env.STORAGE_PROVIDER === 'local') {
    const root = resolve(app.ctx.env.STORAGE_LOCAL_DIR)
    mkdirSync(root, { recursive: true })
    await app.register(fastifyStatic, {
      root,
      prefix: '/static/',
      decorateReply: false,
      cacheControl: true,
      maxAge: '7d',
    })
  }

  await app.register(healthRoutes)
  await app.register(placeholderRoutes, { prefix: '/placeholder' })
  await app.register(authRoutes, { prefix: '/auth' })
  await app.register(homeRoutes, { prefix: '/home' })
  await app.register(movieRoutes, { prefix: '/movies' })
  await app.register(genreRoutes, { prefix: '/genres' })
  await app.register(searchRoutes, { prefix: '/search' })
  await app.register(watchRoutes, { prefix: '/watch' })
  await app.register(libraryRoutes)
  await app.register(recommendationRoutes, { prefix: '/recommendations' })
  await app.register(adRoutes, { prefix: '/ads' })
  await app.register(consentRoutes, { prefix: '/consent' })
  await app.register(analyticsRoutes, { prefix: '/analytics' })
  await app.register(subscriptionRoutes, { prefix: '/subscription' })
  await app.register(adminRoutes, { prefix: '/admin' })

  return app
}

function cryptoRandomId(): string {
  return globalThis.crypto.randomUUID()
}
