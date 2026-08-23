import fp from 'fastify-plugin'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import cookie from '@fastify/cookie'
import rateLimit from '@fastify/rate-limit'
import { COOKIE_NAMES } from '@streambox/config'
import { pseudonymise } from '../lib/crypto.js'

/**
 * Transport-level hardening: secure headers, a strict CORS allow-list,
 * signed cookies and Redis-backed rate limiting.
 */
export default fp(
  async (app) => {
    const { env, redis } = app.ctx

    await app.register(helmet, {
      // The API serves JSON and (in dev) static assets; a tight CSP is fine.
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          mediaSrc: ["'self'", 'blob:'],
          styleSrc: ["'self'", "'unsafe-inline'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hsts: env.NODE_ENV === 'production' ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    })

    await app.register(cors, {
      origin(origin, callback) {
        // Same-origin / server-to-server requests have no Origin header.
        if (!origin) return callback(null, true)
        if (env.CORS_ORIGINS.includes(origin)) return callback(null, true)
        return callback(new Error('Origin not allowed by CORS policy'), false)
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'content-type',
        'authorization',
        'x-request-id',
        'x-session-id',
        'x-consent',
        'x-csrf-token',
      ],
      exposedHeaders: ['x-request-id'],
      maxAge: 600,
    })

    await app.register(cookie, {
      secret: env.COOKIE_SECRET,
      parseOptions: {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.COOKIE_SECURE,
        path: '/',
      },
    })

    await app.register(rateLimit, {
      global: true,
      max: env.RATE_LIMIT_MAX,
      timeWindow: env.RATE_LIMIT_WINDOW,
      // Shared across API instances when Redis is up; per-instance otherwise.
      redis: redis.status === 'end' ? undefined : redis,
      // Authenticated users get their own bucket; everyone else shares by IP.
      keyGenerator: (request) =>
        request.auth?.userId ?? pseudonymise(request.ip, env.ANALYTICS_SALT) ?? request.ip,
      allowList: (request) => request.url === '/health' || request.url === '/health/ready',
      /*
       * The builder's result is thrown as the error, so it must carry
       * `statusCode` — without it the central handler cannot tell a throttled
       * request from an internal failure and would answer 500.
       */
      errorResponseBuilder: (_request, context) => ({
        statusCode: 429,
        code: 'RATE_LIMITED',
        error: 'Too Many Requests',
        message: `Too many requests — retry in ${Math.ceil(context.ttl / 1000)}s`,
      }),
    })

    /**
     * Double-submit CSRF check for cookie-authenticated state changes.
     *
     * The refresh cookie is `SameSite=Lax`, which already blocks cross-site
     * POSTs, but the explicit header check protects the endpoints that accept
     * the cookie alone (refresh / logout).
     */
    app.decorateRequest('csrfChecked', false)
    app.addHook('onRequest', async (request, reply) => {
      if (!CSRF_PROTECTED.some((path) => request.url.startsWith(path))) return
      if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(request.method)) return
      // Requests carrying a bearer token cannot be forged by a third-party site.
      if (request.headers.authorization) return
      const cookieToken = request.cookies[COOKIE_NAMES.refreshToken]
      if (!cookieToken) return
      const header = request.headers['x-csrf-token']
      const expected = request.cookies[COOKIE_NAMES.csrf]
      if (typeof header !== 'string' || !expected || header !== expected) {
        return reply.status(403).send({
          error: {
            code: 'CSRF_TOKEN_INVALID',
            message: 'Missing or mismatched CSRF token',
            errorId: String(request.id),
          },
        })
      }
    })
  },
  { name: 'security', dependencies: ['context'] },
)

/** Endpoints that accept the refresh cookie as the only credential. */
const CSRF_PROTECTED = ['/auth/refresh', '/auth/logout']
