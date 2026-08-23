import { PrismaClient } from '@prisma/client'

export type Db = PrismaClient

let client: PrismaClient | null = null

/**
 * Single Prisma instance per process. `globalThis` reuse keeps `tsx watch` from
 * exhausting Postgres connections on every reload.
 */
export function getPrisma(logQueries = false): PrismaClient {
  const globalRef = globalThis as typeof globalThis & { __streamboxPrisma?: PrismaClient }
  if (globalRef.__streamboxPrisma) return globalRef.__streamboxPrisma
  if (client) return client

  client = new PrismaClient({
    log: logQueries ? ['query', 'warn', 'error'] : ['warn', 'error'],
  })

  if (process.env.NODE_ENV !== 'production') globalRef.__streamboxPrisma = client
  return client
}

export async function disconnectPrisma(): Promise<void> {
  const globalRef = globalThis as typeof globalThis & { __streamboxPrisma?: PrismaClient }
  await client?.$disconnect()
  await globalRef.__streamboxPrisma?.$disconnect()
  client = null
  delete globalRef.__streamboxPrisma
}
