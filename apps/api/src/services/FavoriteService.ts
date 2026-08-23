import type { PrismaClient } from '@prisma/client'
import type { FavoriteItem, Paginated } from '@streambox/types'
import { notFound } from '../lib/errors.js'
import { MovieService } from './MovieService.js'
import type { AnalyticsService } from './AnalyticsService.js'

export class FavoriteService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly movies: MovieService,
    private readonly analytics: AnalyticsService,
  ) {}

  async list(
    userId: string,
    options: { page: number; perPage: number },
  ): Promise<Paginated<FavoriteItem>> {
    const skip = (options.page - 1) * options.perPage
    const where = { userId, movie: { status: 'PUBLISHED' as const } }
    const [rows, total] = await Promise.all([
      this.prisma.favorite.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: options.perPage,
        include: { movie: { select: MovieService.summarySelect } },
      }),
      this.prisma.favorite.count({ where }),
    ])

    return {
      items: rows.map((row) => ({
        id: row.id,
        movie: this.movies.toSummary(row.movie),
        createdAt: row.createdAt.toISOString(),
      })),
      meta: {
        page: options.page,
        perPage: options.perPage,
        total,
        totalPages: Math.max(1, Math.ceil(total / options.perPage)),
        hasNext: skip + rows.length < total,
      },
    }
  }

  /** Idempotent — repeating the call keeps the original `createdAt`. */
  async add(
    userId: string,
    movieIdOrSlug: string,
    context: { sessionHash?: string | null; consent?: { analytics: boolean; advertising: boolean } } = {},
  ): Promise<FavoriteItem> {
    const movie = await this.prisma.movie.findFirst({
      where: { OR: [{ id: movieIdOrSlug }, { slug: movieIdOrSlug }], status: 'PUBLISHED' },
      select: MovieService.summarySelect,
    })
    if (!movie) throw notFound('Movie')

    const row = await this.prisma.favorite.upsert({
      where: { userId_movieId: { userId, movieId: movie.id } },
      create: { userId, movieId: movie.id },
      update: {},
      include: { movie: { select: MovieService.summarySelect } },
    })

    await this.analytics.track(
      {
        type: 'favorite_add',
        userId,
        movieId: movie.id,
        sessionHash: context.sessionHash ?? null,
      },
      { consent: context.consent },
    )

    return {
      id: row.id,
      movie: this.movies.toSummary(row.movie),
      createdAt: row.createdAt.toISOString(),
    }
  }

  async remove(
    userId: string,
    movieIdOrSlug: string,
    context: { sessionHash?: string | null; consent?: { analytics: boolean; advertising: boolean } } = {},
  ): Promise<{ removed: boolean }> {
    const movie = await this.prisma.movie.findFirst({
      where: { OR: [{ id: movieIdOrSlug }, { slug: movieIdOrSlug }] },
      select: { id: true },
    })
    if (!movie) throw notFound('Movie')

    const result = await this.prisma.favorite.deleteMany({ where: { userId, movieId: movie.id } })
    if (result.count > 0) {
      await this.analytics.track(
        {
          type: 'favorite_remove',
          userId,
          movieId: movie.id,
          sessionHash: context.sessionHash ?? null,
        },
        { consent: context.consent },
      )
    }
    return { removed: result.count > 0 }
  }

  async ids(userId: string): Promise<string[]> {
    const rows = await this.prisma.favorite.findMany({
      where: { userId },
      select: { movieId: true },
    })
    return rows.map((row) => row.movieId)
  }
}
