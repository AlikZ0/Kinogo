import type { PrismaClient, Prisma } from '@prisma/client'

export interface AuditEntry {
  actorId?: string | null
  action: string
  entity: string
  entityId?: string | null
  meta?: Record<string, unknown>
  ipHash?: string | null
}

/**
 * Append-only trail for privileged and security-relevant actions.
 *
 * Writes are fire-and-forget: an audit failure is logged but must never break
 * the operation the administrator just performed.
 */
export class AuditService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly onError: (error: unknown) => void = () => {},
  ) {}

  record(entry: AuditEntry): void {
    void this.prisma.auditLog
      .create({
        data: {
          actorId: entry.actorId ?? null,
          action: entry.action.slice(0, 80),
          entity: entry.entity.slice(0, 60),
          entityId: entry.entityId ?? null,
          meta: (entry.meta ?? {}) as Prisma.InputJsonValue,
          ipHash: entry.ipHash ?? null,
        },
      })
      .catch(this.onError)
  }

  async list(options: { page: number; perPage: number; entity?: string; actorId?: string }) {
    const where = {
      ...(options.entity ? { entity: options.entity } : {}),
      ...(options.actorId ? { actorId: options.actorId } : {}),
    }
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (options.page - 1) * options.perPage,
        take: options.perPage,
        include: { actor: { select: { id: true, email: true, role: true } } },
      }),
      this.prisma.auditLog.count({ where }),
    ])
    return { items, total }
  }
}
