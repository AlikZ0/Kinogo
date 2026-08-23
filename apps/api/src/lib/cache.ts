import type { Redis } from 'ioredis'

/**
 * Thin JSON cache over Redis that fails open.
 *
 * Every method swallows transport errors and reports a miss, so a Redis
 * problem can never turn into a 500 on a read path.
 */
export class Cache {
  constructor(
    private readonly redis: Redis,
    private readonly log: (message: string, error: unknown) => void = () => {},
  ) {}

  static key(namespace: string, ...parts: Array<string | number | boolean | undefined | null>) {
    const tail = parts.map((p) => (p === undefined || p === null ? '_' : String(p))).join(':')
    return tail ? `${namespace}:${tail}` : namespace
  }

  async get<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.redis.get(key)
      return raw ? (JSON.parse(raw) as T) : null
    } catch (error) {
      this.log(`cache get failed for ${key}`, error)
      return null
    }
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', Math.max(1, ttlSeconds))
    } catch (error) {
      this.log(`cache set failed for ${key}`, error)
    }
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length === 0) return
    try {
      await this.redis.del(...keys)
    } catch (error) {
      this.log(`cache del failed`, error)
    }
  }

  /** Invalidates a whole namespace with a non-blocking SCAN. */
  async invalidatePrefix(prefix: string): Promise<void> {
    try {
      let cursor = '0'
      do {
        const [next, keys] = await this.redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 250)
        cursor = next
        if (keys.length > 0) await this.redis.del(...keys)
      } while (cursor !== '0')
    } catch (error) {
      this.log(`cache invalidate failed for ${prefix}`, error)
    }
  }

  /** Read-through helper: `factory` only runs on a miss. */
  async wrap<T>(key: string, ttlSeconds: number, factory: () => Promise<T>): Promise<T> {
    const hit = await this.get<T>(key)
    if (hit !== null) return hit
    const value = await factory()
    await this.set(key, value, ttlSeconds)
    return value
  }

  /**
   * Fixed-window counter used for ad frequency capping.
   * Returns `-1` when the counter is unavailable, so callers can decide
   * whether an unknown count should fail open or closed.
   */
  async incrementWindow(key: string, windowSeconds: number): Promise<number> {
    try {
      const count = await this.redis.incr(key)
      if (count === 1) await this.redis.expire(key, Math.max(1, windowSeconds))
      return count
    } catch (error) {
      this.log(`cache incr failed for ${key}`, error)
      return -1
    }
  }

  async count(key: string): Promise<number> {
    const raw = await this.get<number | string>(key)
    const parsed = typeof raw === 'string' ? Number.parseInt(raw, 10) : raw
    return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : 0
  }

  /** Raw counter read (INCR values are plain integers, not JSON). */
  async rawCount(key: string): Promise<number> {
    return (await this.rawCountOrNull(key)) ?? 0
  }

  /**
   * Raw counter read that distinguishes "zero" from "unknown".
   *
   * Returns `null` when the counter cannot be read at all, so a caller can
   * decide whether an unknown count should fail open or closed.
   */
  async rawCountOrNull(key: string): Promise<number | null> {
    try {
      const raw = await this.redis.get(key)
      const parsed = Number.parseInt(raw ?? '0', 10)
      return Number.isFinite(parsed) ? parsed : 0
    } catch (error) {
      this.log(`cache read failed for ${key}`, error)
      return null
    }
  }

  async ttl(key: string): Promise<number> {
    try {
      return await this.redis.ttl(key)
    } catch {
      return -1
    }
  }
}
