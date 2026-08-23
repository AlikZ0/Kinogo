import { Redis } from 'ioredis'

export type RedisLike = Redis

/**
 * Redis connection used for caching, rate limiting and ad frequency capping.
 *
 * Caching is an optimisation, never a correctness requirement: if Redis is
 * unreachable the API keeps serving from Postgres (see `Cache`), so a Redis
 * outage degrades latency instead of taking the site down.
 */
export function createRedis(url: string, onError?: (error: Error) => void): Redis {
  const redis = new Redis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    connectTimeout: 3000,
    retryStrategy: (attempt) => Math.min(attempt * 500, 5000),
  })
  redis.on('error', (error: Error) => onError?.(error))
  return redis
}
