import { randomUUID } from 'node:crypto'
import fp from 'fastify-plugin'

/**
 * Structured request logging.
 *
 * Every line carries requestId, method, path, statusCode, duration and (when
 * known) userId, which is what makes production incidents traceable.
 */
export default fp(
  async (app) => {
    app.addHook('onRequest', async (request, reply) => {
      const incoming = request.headers['x-request-id']
      const requestId = typeof incoming === 'string' && incoming.length <= 64 ? incoming : randomUUID()
      request.id = requestId
      reply.header('x-request-id', requestId)
    })

    app.addHook('onResponse', async (request, reply) => {
      request.log.info(
        {
          requestId: request.id,
          userId: request.auth?.userId ?? null,
          method: request.method,
          path: request.routeOptions?.url ?? request.url,
          statusCode: reply.statusCode,
          durationMs: Number(reply.elapsedTime.toFixed(2)),
        },
        'request completed',
      )
    })
  },
  { name: 'logging' },
)
