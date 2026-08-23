import type { PrismaClient } from '@prisma/client'
import type { Env } from '@streambox/config/env'
import type { ConsentState } from '@streambox/types'

export interface ConsentInput {
  analytics: boolean
  advertising: boolean
  version: number
}

/**
 * Stores and resolves cookie/advertising consent.
 *
 * The browser keeps the authoritative copy in a first-party cookie so the very
 * first render can decide whether to load any ad SDK; the API keeps a durable
 * record for compliance evidence and for signed-in users across devices.
 */
export class ConsentService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: Env,
  ) {}

  get required(): boolean {
    return this.env.CONSENT_REQUIRED
  }

  get version(): number {
    return this.env.CONSENT_VERSION
  }

  /** Default state before the visitor has decided anything. */
  defaults(): ConsentState {
    const permitted = !this.env.CONSENT_REQUIRED
    return {
      essential: true,
      analytics: permitted,
      advertising: permitted,
      version: this.env.CONSENT_VERSION,
      decidedAt: null,
    }
  }

  async save(
    input: ConsentInput,
    identity: { userId?: string | null; sessionHash?: string | null },
  ): Promise<ConsentState> {
    const record = await this.prisma.consentRecord.create({
      data: {
        userId: identity.userId ?? null,
        sessionHash: identity.sessionHash ?? null,
        analytics: input.analytics,
        advertising: input.advertising,
        version: input.version,
      },
    })
    return {
      essential: true,
      analytics: record.analytics,
      advertising: record.advertising,
      version: record.version,
      decidedAt: record.createdAt.toISOString(),
    }
  }

  /** Most recent recorded decision for a user or anonymous session. */
  async latest(identity: {
    userId?: string | null
    sessionHash?: string | null
  }): Promise<ConsentState> {
    if (!identity.userId && !identity.sessionHash) return this.defaults()
    const record = await this.prisma.consentRecord.findFirst({
      where: identity.userId
        ? { userId: identity.userId }
        : { sessionHash: identity.sessionHash ?? undefined },
      orderBy: { createdAt: 'desc' },
    })
    if (!record) return this.defaults()
    // A bumped policy version invalidates the old decision.
    if (record.version < this.env.CONSENT_VERSION) return this.defaults()
    return {
      essential: true,
      analytics: record.analytics,
      advertising: record.advertising,
      version: record.version,
      decidedAt: record.createdAt.toISOString(),
    }
  }
}
