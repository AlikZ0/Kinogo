import type { FastifyPluginAsync } from 'fastify'

/** Liveness and readiness endpoints for Docker/Nginx/orchestrators. */
const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get('/health', async () => ({
    status: 'ok',
    service: 'streambox-api',
    uptimeSeconds: Math.round(process.uptime()),
  }))

  app.get('/health/ready', async (_request, reply) => {
    const checks: Record<string, 'ok' | 'down'> = { database: 'down', redis: 'down' }

    try {
      await app.ctx.prisma.$queryRaw`SELECT 1`
      checks.database = 'ok'
    } catch (error) {
      app.log.error({ err: String(error) }, 'readiness: database check failed')
    }

    try {
      const pong = await app.ctx.redis.ping()
      checks.redis = pong === 'PONG' ? 'ok' : 'down'
    } catch {
      // Redis is a cache, not a hard dependency — reported but not fatal.
      checks.redis = 'down'
    }

    const ready = checks.database === 'ok'
    return reply.status(ready ? 200 : 503).send({ ready, checks })
  })
}

export default healthRoutes
