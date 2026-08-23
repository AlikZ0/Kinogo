import type { PrismaClient } from '@prisma/client'
import { CACHE_KEYS, CACHE_TTL, RECOMMENDATION_WEIGHTS } from '@streambox/config'
import type { MovieSummary } from '@streambox/types'
import { Cache } from '../lib/cache.js'
import { MovieService } from './MovieService.js'

/** Candidate pool size before scoring — bounded so the query stays cheap. */
const CANDIDATE_LIMIT = 300
/** Watch history rows considered when profiling a viewer's taste. */
const HISTORY_WINDOW = 40
const RECENT_ACTIVITY_WINDOW_DAYS = 30

interface ScoredMovie {
  movie: MovieSummary
  score: number
  breakdown: Record<string, number>
}

/**
 * Content-based recommender.
 *
 *   score = genreMatch·0.4 + popularity·0.3 + rating·0.2 + recentActivity·0.1
 *
 * Every input is normalised to 0..1 first, so the weights behave as advertised
 * and can be re-tuned from configuration. The public surface (`forUser`) is
 * deliberately narrow: replacing this with an ML ranker means implementing the
 * same method, nothing else changes.
 */
export class RecommendationService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly cache: Cache,
    private readonly movies: MovieService,
  ) {}

  async forUser(userId: string | null, limit: number): Promise<MovieSummary[]> {
    if (!userId) {
      // Anonymous visitors get the popularity/rating blend only.
      return this.movies.trending(limit)
    }

    const [history, favorites] = await Promise.all([
      this.prisma.watchHistory.findMany({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
        take: HISTORY_WINDOW,
        select: {
          movieId: true,
          updatedAt: true,
          completed: true,
          movie: { select: { genres: { select: { genreId: true } } } },
        },
      }),
      this.prisma.favorite.findMany({
        where: { userId },
        take: HISTORY_WINDOW,
        select: { movieId: true, movie: { select: { genres: { select: { genreId: true } } } } },
      }),
    ])

    const seen = new Set<string>([
      ...history.map((row) => row.movieId),
      ...favorites.map((row) => row.movieId),
    ])

    // Genre affinity: favourites weigh double, completed titles 1.5x.
    const affinity = new Map<string, number>()
    for (const row of history) {
      const weight = row.completed ? 1.5 : 1
      for (const link of row.movie.genres) {
        affinity.set(link.genreId, (affinity.get(link.genreId) ?? 0) + weight)
      }
    }
    for (const row of favorites) {
      for (const link of row.movie.genres) {
        affinity.set(link.genreId, (affinity.get(link.genreId) ?? 0) + 2)
      }
    }

    if (affinity.size === 0) return this.movies.trending(limit)

    const maxAffinity = Math.max(...affinity.values())
    const topGenres = [...affinity.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([genreId]) => genreId)

    const candidates = await this.prisma.movie.findMany({
      where: {
        status: 'PUBLISHED',
        id: { notIn: seen.size > 0 ? [...seen] : undefined },
        genres: { some: { genreId: { in: topGenres } } },
      },
      orderBy: [{ popularity: 'desc' }],
      take: CANDIDATE_LIMIT,
      select: {
        ...MovieService.summarySelect,
        publishedAt: true,
        popularity: true,
        viewCount: true,
      },
    })

    const maxPopularity = Math.max(1, ...candidates.map((row) => row.popularity))
    const now = Date.now()

    const scored: ScoredMovie[] = candidates.map((row) => {
      const genreScore =
        row.genres.reduce((sum, link) => sum + (affinity.get(link.genre.id) ?? 0), 0) /
        (maxAffinity * Math.max(1, row.genres.length))
      const popularityScore = row.popularity / maxPopularity
      const ratingScore = (row.rating ?? 0) / 10
      const ageDays = row.publishedAt
        ? (now - row.publishedAt.getTime()) / 86_400_000
        : RECENT_ACTIVITY_WINDOW_DAYS * 2
      const recencyScore = Math.max(0, 1 - ageDays / (RECENT_ACTIVITY_WINDOW_DAYS * 2))

      const score =
        Math.min(1, genreScore) * RECOMMENDATION_WEIGHTS.genreMatch +
        popularityScore * RECOMMENDATION_WEIGHTS.popularity +
        ratingScore * RECOMMENDATION_WEIGHTS.rating +
        recencyScore * RECOMMENDATION_WEIGHTS.recentActivity

      return {
        movie: this.movies.toSummary(row),
        score,
        breakdown: { genreScore, popularityScore, ratingScore, recencyScore },
      }
    })

    scored.sort((a, b) => b.score - a.score)
    const top = scored.slice(0, limit).map((entry) => entry.movie)

    // Backfill with trending if the viewer's taste profile is still thin.
    if (top.length < limit) {
      const filler = await this.movies.trending(limit * 2)
      for (const movie of filler) {
        if (top.length >= limit) break
        if (seen.has(movie.id) || top.some((item) => item.id === movie.id)) continue
        top.push(movie)
      }
    }

    return top
  }

  /** Cached, genre-seeded row for anonymous visitors on the home page. */
  async byGenre(genreSlug: string, limit: number): Promise<MovieSummary[]> {
    const rows = await this.cache.wrap(
      Cache.key(CACHE_KEYS.trending, 'genre', genreSlug, limit),
      CACHE_TTL.trending,
      async () =>
        this.prisma.movie.findMany({
          where: { status: 'PUBLISHED', genres: { some: { genre: { slug: genreSlug } } } },
          orderBy: [{ popularity: 'desc' }],
          take: limit,
          select: MovieService.summarySelect,
        }),
    )
    return rows.map((row) => this.movies.toSummary(row))
  }
}
