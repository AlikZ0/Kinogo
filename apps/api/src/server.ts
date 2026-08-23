import { loadEnv } from '@streambox/config/env'
import { buildApp } from './app.js'
import { createContext } from './context.js'

/** Process entry point: boots the API and wires graceful shutdown. */
async function main(): Promise<void> {
  const env = loadEnv()
  const context = createContext({ env })
  const app = await buildApp({ context })

  const close = async (signal: string) => {
    app.log.info({ signal }, 'shutting down')
    try {
      await app.close()
      process.exit(0)
    } catch (error) {
      app.log.error({ err: String(error) }, 'graceful shutdown failed')
      process.exit(1)
    }
  }

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void close(signal))
  }

  process.on('unhandledRejection', (reason) => {
    app.log.error({ err: String(reason) }, 'unhandled rejection')
  })

  try {
    await app.listen({ host: env.API_HOST, port: env.API_PORT })
    app.log.info(
      {
        port: env.API_PORT,
        env: env.NODE_ENV,
        providers: {
          video: env.VIDEO_PROVIDER,
          ads: env.AD_PROVIDER,
          payment: env.PAYMENT_PROVIDER,
          storage: env.STORAGE_PROVIDER,
          analytics: env.ANALYTICS_PROVIDER,
        },
      },
      'StreamBox API ready',
    )
  } catch (error) {
    app.log.error({ err: error }, 'failed to start')
    process.exit(1)
  }
}

void main()
