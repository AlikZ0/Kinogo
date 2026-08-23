import fp from 'fastify-plugin'
import type { AppContext } from '../context.js'
import { createContext } from '../context.js'

export interface ContextPluginOptions {
  context?: AppContext
}

/**
 * Builds (or accepts, for tests) the dependency container and exposes it as
 * `app.ctx`. Also connects Redis and drains the analytics buffer on shutdown.
 */
export default fp<ContextPluginOptions>(
  async (app, options) => {
    const context =
      options.context ??
      createContext({
        logger: {
          warn: (payload, message) => app.log.warn(payload as object, message),
          info: (payload, message) => app.log.info(payload as object, message),
          error: (payload, message) => app.log.error(payload as object, message),
        },
      })

    app.decorate('ctx', context)

    app.addHook('onReady', async () => {
      try {
        // `lazyConnect` means the first command would otherwise pay the cost.
        if (context.redis.status === 'wait') await context.redis.connect()
      } catch (error) {
        app.log.warn({ err: String(error) }, 'redis unavailable — cache disabled')
      }
    })

    app.addHook('onClose', async () => {
      await context.services.analytics.flush().catch(() => {})
      await context.redis.quit().catch(() => {})
      await context.prisma.$disconnect().catch(() => {})
    })
  },
  { name: 'context' },
)
