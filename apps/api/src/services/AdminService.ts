import type { PrismaClient } from '@prisma/client'
import { CACHE_KEYS, CACHE_TTL, PLANS } from '@streambox/config'
import type { AdminDashboardStats } from '@streambox/types'
import { Cache } from '../lib/cache.js'
import type { AuditService } from './AuditService.js'

/** Placeholder eCPM used for the revenue estimate shown on the dashboard. */
const PLACEHOLDER_ECPM_CENTS = 250

interface TimelineRow {
  date: string
  views: bigint | number
  impressions: bigint | number
  clicks: bigint | number
}

/**
 * Reporting for the admin panel.
 *
 * Revenue is an explicit *estimate* derived from a configurable placeholder
 * eCPM — real numbers must come from the ad network's own reporting API.
 */
export class AdminService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly cache: Cache,
    private readonly audit: AuditService,
  ) {}

  async dashboard(days: number): Promise<AdminDashboardStats> {
    const cacheKey = Cache.key(CACHE_KEYS.dashboard, days)
    return this.cache.wrap(cacheKey, CACHE_TTL.dashboard, async () => {
      const since = new Date(Date.now() - days * 86_400_000)
      const last7 = new Date(Date.now() - 7 * 86_400_000)

      const [
        usersTotal,
        usersNew,
        usersPremium,
        moviesTotal,
        moviesPublished,
        moviesDraft,
        viewAggregate,
        viewsRecent,
        watchAggregate,
        watchRecentAggregate,
        adCounts,
        subsActive,
        subsCanceled,
        topMovies,
        timeline,
      ] = await Promise.all([
        this.prisma.user.count(),
        this.prisma.user.count({ where: { createdAt: { gte: last7 } } }),
        this.prisma.user.count({ where: { plan: 'PREMIUM' } }),
        this.prisma.movie.count(),
        this.prisma.movie.count({ where: { status: 'PUBLISHED' } }),
        this.prisma.movie.count({ where: { status: 'DRAFT' } }),
        this.prisma.movie.aggregate({ _sum: { viewCount: true } }),
        this.prisma.analyticsEvent.count({
          where: { type: 'movie_view', createdAt: { gte: last7 } },
        }),
        this.prisma.watchHistory.aggregate({ _sum: { progressSeconds: true } }),
        this.prisma.watchHistory.aggregate({
          _sum: { progressSeconds: true },
          where: { updatedAt: { gte: last7 } },
        }),
        this.prisma.adEvent.groupBy({
          by: ['eventType'],
          where: { createdAt: { gte: since } },
          _count: { _all: true },
        }),
        this.prisma.subscription.count({ where: { status: 'ACTIVE', plan: 'PREMIUM' } }),
        this.prisma.subscription.count({ where: { status: { in: ['CANCELED', 'EXPIRED'] } } }),
        this.prisma.movie.findMany({
          orderBy: { viewCount: 'desc' },
          take: 10,
          select: { id: true, title: true, slug: true, viewCount: true },
        }),
        this.timeline(days),
      ])

      const adCount = (type: string) =>
        adCounts.find((row) => row.eventType === type)?._count._all ?? 0

      const impressions = adCount('AD_IMPRESSION')
      const clicks = adCount('AD_CLICK')
      const premiumPlan = PLANS.find((plan) => plan.plan === 'PREMIUM')

      return {
        users: { total: usersTotal, newLast7Days: usersNew, premium: usersPremium },
        movies: { total: moviesTotal, published: moviesPublished, draft: moviesDraft },
        views: { total: viewAggregate._sum.viewCount ?? 0, last7Days: viewsRecent },
        watchTime: {
          totalMinutes: Math.round((watchAggregate._sum.progressSeconds ?? 0) / 60),
          last7DaysMinutes: Math.round((watchRecentAggregate._sum.progressSeconds ?? 0) / 60),
        },
        ads: {
          impressions,
          clicks,
          ctr: impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0,
          completions: adCount('AD_COMPLETE'),
          skips: adCount('AD_SKIP'),
          revenuePlaceholderCents: Math.round((impressions / 1000) * PLACEHOLDER_ECPM_CENTS),
        },
        subscriptions: {
          active: subsActive,
          canceled: subsCanceled,
          mrrPlaceholderCents: subsActive * (premiumPlan?.priceCents ?? 0),
        },
        topMovies: topMovies.map((movie) => ({
          id: movie.id,
          title: movie.title,
          slug: movie.slug,
          views: movie.viewCount,
        })),
        timeline,
      }
    })
  }

  /** Per-placement funnel for the advertising screen. */
  async adStats(options: { days: number; placementId?: string }) {
    const since = new Date(Date.now() - options.days * 86_400_000)
    const grouped = await this.prisma.adEvent.groupBy({
      by: ['placementId', 'eventType'],
      where: {
        createdAt: { gte: since },
        ...(options.placementId ? { placementId: options.placementId } : {}),
      },
      _count: { _all: true },
    })

    const placements = await this.prisma.adPlacement.findMany({
      orderBy: { type: 'asc' },
      ...(options.placementId ? { where: { id: options.placementId } } : {}),
    })

    return placements.map((placement) => {
      const rows = grouped.filter((row) => row.placementId === placement.id)
      const count = (type: string) =>
        rows.find((row) => row.eventType === type)?._count._all ?? 0
      const impressions = count('AD_IMPRESSION')
      const clicks = count('AD_CLICK')
      return {
        placement: {
          id: placement.id,
          name: placement.name,
          slug: placement.slug,
          type: placement.type,
          provider: placement.provider,
          enabled: placement.enabled,
          config: (placement.config ?? {}) as Record<string, unknown>,
        },
        requests: count('AD_REQUEST'),
        loaded: count('AD_LOADED'),
        impressions,
        starts: count('AD_START'),
        quartile25: count('AD_QUARTILE_25'),
        quartile50: count('AD_QUARTILE_50'),
        quartile75: count('AD_QUARTILE_75'),
        completes: count('AD_COMPLETE'),
        skips: count('AD_SKIP'),
        clicks,
        errors: count('AD_ERROR'),
        ctr: impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0,
        completionRate:
          impressions > 0 ? Number(((count('AD_COMPLETE') / impressions) * 100).toFixed(2)) : 0,
        revenuePlaceholderCents: Math.round((impressions / 1000) * PLACEHOLDER_ECPM_CENTS),
      }
    })
  }

  async invalidateDashboard(): Promise<void> {
    await this.cache.invalidatePrefix(CACHE_KEYS.dashboard)
  }

  get auditLog(): AuditService {
    return this.audit
  }

  /**
   * Daily views / impressions / clicks. One grouped query per source, joined in
   * memory over a generated date spine so gaps show as zeros.
   */
  private async timeline(days: number): Promise<AdminDashboardStats['timeline']> {
    const rows = await this.prisma.$queryRaw<TimelineRow[]>`
      WITH spine AS (
        SELECT generate_series(
          date_trunc('day', now()) - make_interval(days => ${days - 1}::int),
          date_trunc('day', now()),
          interval '1 day'
        ) AS day
      ),
      views AS (
        SELECT date_trunc('day', "createdAt") AS day, count(*) AS total
        FROM "AnalyticsEvent"
        WHERE "type" = 'movie_view'
          AND "createdAt" >= date_trunc('day', now()) - make_interval(days => ${days - 1}::int)
        GROUP BY 1
      ),
      ads AS (
        SELECT date_trunc('day', "createdAt") AS day,
               count(*) FILTER (WHERE "eventType" = 'AD_IMPRESSION') AS impressions,
               count(*) FILTER (WHERE "eventType" = 'AD_CLICK') AS clicks
        FROM "AdEvent"
        WHERE "createdAt" >= date_trunc('day', now()) - make_interval(days => ${days - 1}::int)
        GROUP BY 1
      )
      SELECT to_char(spine.day, 'YYYY-MM-DD') AS date,
             COALESCE(views.total, 0) AS views,
             COALESCE(ads.impressions, 0) AS impressions,
             COALESCE(ads.clicks, 0) AS clicks
      FROM spine
      LEFT JOIN views ON views.day = spine.day
      LEFT JOIN ads ON ads.day = spine.day
      ORDER BY spine.day ASC
    `
    return rows.map((row) => ({
      date: row.date,
      views: Number(row.views),
      impressions: Number(row.impressions),
      clicks: Number(row.clicks),
    }))
  }
}
