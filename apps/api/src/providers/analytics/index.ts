import type { PrismaClient } from '@prisma/client'
import type { Env } from '@streambox/config/env'
import { ConsoleAnalyticsProvider, NoopAnalyticsProvider } from './ConsoleAnalyticsProvider.js'
import { DatabaseAnalyticsProvider } from './DatabaseAnalyticsProvider.js'
import type { AnalyticsEvent, AnalyticsProvider } from './types.js'

export * from './types.js'
export { DatabaseAnalyticsProvider } from './DatabaseAnalyticsProvider.js'
export { ConsoleAnalyticsProvider, NoopAnalyticsProvider } from './ConsoleAnalyticsProvider.js'

export function createAnalyticsProvider(
  env: Env,
  prisma: PrismaClient,
  hooks: { log: (event: AnalyticsEvent) => void; onError: (error: unknown) => void },
): AnalyticsProvider {
  if (!env.ANALYTICS_ENABLED) return new NoopAnalyticsProvider()
  switch (env.ANALYTICS_PROVIDER) {
    case 'console':
      return new ConsoleAnalyticsProvider(hooks.log)
    case 'noop':
      return new NoopAnalyticsProvider()
    case 'database':
    default:
      return new DatabaseAnalyticsProvider(prisma, hooks.onError)
  }
}
