import type { Prisma, PrismaClient } from '@prisma/client'
import type { Env } from '@streambox/config/env'
import { CACHE_KEYS, CACHE_TTL } from '@streambox/config'
import type {
  GenreDto,
  MovieDetail,
  MovieSummary,
  Paginated,
  SeasonDto,
} from '@streambox/types'
import type { CatalogQuery } from '@streambox/validation'
import { Cache } from '../lib/cache.js'
import { notFound } from '../lib/errors.js'

/** Columns needed to build a MovieSummary. */
const summarySelect = {
  id: true,
  slug: true,
  title: true,
  originalTitle: true,
  year: true,
  duration: true,
  ageRating: true,
  posterUrl: true,
  rating: true,
  type: true,
  genres: { select: { genre: { select: { id: true, name: true, slug: true } } } },
} satisfies Prisma.MovieSelect

type SummaryRow = Prisma.MovieGetPayload<{ select: typeof summarySelect }>

/** Movie row with everything the detail DTO needs. */
type DetailRow = Prisma.MovieGetPayload<{
  include: {
    genres: { include: { genre: true } }
    seasons: { include: { episodes: true } }
  }
}>

export class MovieService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly cache: Cache,
    private readonly env: Env,
  ) {}

  /* ------------------------------------------------------------- catalogue */

  async list(query: CatalogQuery, viewerId?: string | null): Promise<Paginated<MovieSummary>> {
    const where = this.buildWhere(query)
    const orderBy = this.buildOrder(query.sort)
    const skip = (query.page - 1) * query.perPage

    // Anonymous requests are cacheable; personalised progress is merged after.
    const cacheKey = Cache.key(
      CACHE_KEYS.movieList,
      JSON.stringify({ where, orderBy, skip, take: query.perPage }),
    )

    const page = await this.cache.wrap(cacheKey, CACHE_TTL.movieList, async () => {
      const [rows, total] = await Promise.all([
        this.prisma.movie.findMany({ where, orderBy, skip, take: query.perPage, select: summarySelect }),
        this.prisma.movie.count({ where }),
      ])
      return { rows, total }
    })

    const items = page.rows.map((row) => this.toSummary(row))
    const withProgress = viewerId ? await this.attachProgress(items, viewerId) : items

    return {
      items: withProgress,
      meta: {
        page: query.page,
        perPage: query.perPage,
        total: page.total,
        totalPages: Math.max(1, Math.ceil(page.total / query.perPage)),
        hasNext: skip + page.rows.length < page.total,
      },
    }
  }

  async detail(idOrSlug: string, viewerId?: string | null): Promise<MovieDetail> {
    const cacheKey = Cache.key(CACHE_KEYS.movieDetail, idOrSlug)

    /*
     * The cache stores the finished DTO, not the Prisma row: a row round-trips
     * through JSON, which would turn its `Date` fields into strings and make
     * any later `.toISOString()` call blow up on a cache hit.
     */
    const base = await this.cache.wrap(cacheKey, CACHE_TTL.movieDetail, async () => {
      const row = await this.prisma.movie.findFirst({
        where: {
          OR: [{ slug: idOrSlug }, { id: idOrSlug }],
          status: 'PUBLISHED',
        },
        include: {
          genres: { include: { genre: true } },
          seasons: {
            orderBy: { number: 'asc' },
            include: { episodes: { orderBy: { number: 'asc' } } },
          },
        },
      })
      return row ? this.toDetail(row) : null
    })

    if (!base) throw notFound('Movie')

    if (!viewerId) return base

    const [isFavorite, progress] = await Promise.all([
      this.prisma.favorite
        .findUnique({ where: { userId_movieId: { userId: viewerId, movieId: base.id } } })
        .then(Boolean),
      this.prisma.watchHistory.findUnique({
        where: { userId_movieId: { userId: viewerId, movieId: base.id } },
      }),
    ])

    return {
      ...base,
      isFavorite,
      progress: progress
        ? {
            progressSeconds: progress.progressSeconds,
            percent: this.percent(
              progress.progressSeconds,
              progress.durationSeconds,
              base.duration,
            ),
            completed: progress.completed,
          }
        : null,
    }
  }

  /** Maps a fully-included Movie row onto the public detail DTO. */
  private toDetail(movie: DetailRow): MovieDetail {
    const seasons: SeasonDto[] = (movie.seasons ?? []).map((season) => ({
      id: season.id,
      number: season.number,
      title: season.title,
      episodes: season.episodes.map((episode) => ({
        id: episode.id,
        number: episode.number,
        title: episode.title,
        description: episode.description,
        duration: episode.duration,
        thumbnailUrl: episode.thumbnailUrl,
      })),
    }))

    return {
      id: movie.id,
      slug: movie.slug,
      title: movie.title,
      originalTitle: movie.originalTitle,
      year: movie.year,
      duration: movie.duration,
      ageRating: movie.ageRating,
      posterUrl: movie.posterUrl,
      backdropUrl: movie.backdropUrl,
      trailerUrl: movie.trailerUrl,
      rating: movie.rating,
      type: movie.type,
      status: movie.status,
      description: movie.description,
      language: movie.language,
      popularity: movie.popularity,
      viewCount: movie.viewCount,
      licenseNote: movie.licenseNote,
      isFavorite: false,
      genres: movie.genres.map((link) => ({
        id: link.genre.id,
        name: link.genre.name,
        slug: link.genre.slug,
      })),
      seasons: seasons.length > 0 ? seasons : undefined,
      progress: null,
      createdAt: movie.createdAt.toISOString(),
      updatedAt: movie.updatedAt.toISOString(),
    }
  }

  /** Genre overlap first, then popularity — cheap and good enough without ML. */
  async related(movieId: string, limit: number): Promise<MovieSummary[]> {
    const cacheKey = Cache.key(CACHE_KEYS.related, movieId, limit)
    const rows = await this.cache.wrap(cacheKey, CACHE_TTL.related, async () => {
      const genreIds = (
        await this.prisma.movieGenre.findMany({
          where: { movieId },
          select: { genreId: true },
        })
      ).map((row) => row.genreId)

      if (genreIds.length === 0) {
        return this.prisma.movie.findMany({
          where: { status: 'PUBLISHED', id: { not: movieId } },
          orderBy: { popularity: 'desc' },
          take: limit,
          select: summarySelect,
        })
      }

      return this.prisma.movie.findMany({
        where: {
          status: 'PUBLISHED',
          id: { not: movieId },
          genres: { some: { genreId: { in: genreIds } } },
        },
        orderBy: [{ popularity: 'desc' }, { rating: 'desc' }],
        take: limit,
        select: summarySelect,
      })
    })
    return rows.map((row) => this.toSummary(row))
  }

  /* ---------------------------------------------------------------- search */

  async search(
    query: { q: string; page: number; perPage: number; type?: 'MOVIE' | 'SERIES' },
  ): Promise<Paginated<MovieSummary>> {
    const term = query.q.trim()
    const where: Prisma.MovieWhereInput = {
      status: 'PUBLISHED',
      ...(query.type ? { type: query.type } : {}),
      OR: [
        { title: { contains: term, mode: 'insensitive' } },
        { originalTitle: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        { genres: { some: { genre: { name: { contains: term, mode: 'insensitive' } } } } },
        ...(Number.isFinite(Number(term)) && term.length === 4 ? [{ year: Number(term) }] : []),
      ],
    }
    const skip = (query.page - 1) * query.perPage
    const cacheKey = Cache.key(CACHE_KEYS.search, term, query.type, query.page, query.perPage)

    const page = await this.cache.wrap(cacheKey, CACHE_TTL.search, async () => {
      const [rows, total] = await Promise.all([
        this.prisma.movie.findMany({
          where,
          // Exact title prefix first, then popularity.
          orderBy: [{ popularity: 'desc' }, { title: 'asc' }],
          skip,
          take: query.perPage,
          select: summarySelect,
        }),
        this.prisma.movie.count({ where }),
      ])
      return { rows, total }
    })

    return {
      items: page.rows.map((row) => this.toSummary(row)),
      meta: {
        page: query.page,
        perPage: query.perPage,
        total: page.total,
        totalPages: Math.max(1, Math.ceil(page.total / query.perPage)),
        hasNext: skip + page.rows.length < page.total,
      },
    }
  }

  async autocomplete(term: string, limit: number): Promise<Array<Pick<MovieSummary, 'id' | 'slug' | 'title' | 'year' | 'posterUrl' | 'type'>>> {
    const cacheKey = Cache.key(CACHE_KEYS.search, 'ac', term, limit)
    return this.cache.wrap(cacheKey, CACHE_TTL.search, async () => {
      const rows = await this.prisma.movie.findMany({
        where: {
          status: 'PUBLISHED',
          OR: [
            { title: { startsWith: term, mode: 'insensitive' } },
            { title: { contains: term, mode: 'insensitive' } },
            { originalTitle: { contains: term, mode: 'insensitive' } },
          ],
        },
        orderBy: [{ popularity: 'desc' }],
        take: limit,
        select: { id: true, slug: true, title: true, year: true, posterUrl: true, type: true },
      })
      return rows
    })
  }

  /* ------------------------------------------------------------- home rows */

  async trending(limit: number): Promise<MovieSummary[]> {
    return this.cachedRow('trending', limit, {
      where: { status: 'PUBLISHED' },
      orderBy: [{ popularity: 'desc' }, { viewCount: 'desc' }],
    })
  }

  async popular(limit: number): Promise<MovieSummary[]> {
    return this.cachedRow('popular', limit, {
      where: { status: 'PUBLISHED' },
      orderBy: [{ viewCount: 'desc' }, { rating: 'desc' }],
    })
  }

  async newReleases(limit: number): Promise<MovieSummary[]> {
    return this.cachedRow('new', limit, {
      where: { status: 'PUBLISHED' },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
    })
  }

  async topRated(limit: number): Promise<MovieSummary[]> {
    return this.cachedRow('top', limit, {
      where: { status: 'PUBLISHED', rating: { not: null } },
      orderBy: [{ rating: 'desc' }, { viewCount: 'desc' }],
    })
  }

  /** Hero slot: a high-rated title that has a backdrop to render. */
  async hero(): Promise<MovieDetail | null> {
    const row = await this.cache.wrap(
      Cache.key(CACHE_KEYS.trending, 'hero'),
      CACHE_TTL.trending,
      async () =>
        this.prisma.movie.findFirst({
          where: { status: 'PUBLISHED', backdropUrl: { not: null } },
          orderBy: [{ popularity: 'desc' }],
          select: { slug: true },
        }),
    )
    if (!row) return null
    return this.detail(row.slug)
  }

  async genres(): Promise<GenreDto[]> {
    return this.cache.wrap(CACHE_KEYS.genres, CACHE_TTL.genres, async () => {
      const [rows, counts] = await Promise.all([
        this.prisma.genre.findMany({ orderBy: [{ position: 'asc' }, { name: 'asc' }] }),
        this.prisma.movieGenre.groupBy({
          by: ['genreId'],
          where: { movie: { status: 'PUBLISHED' } },
          _count: { movieId: true },
        }),
      ])
      const countByGenre = new Map(counts.map((row) => [row.genreId, row._count.movieId]))
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        movieCount: countByGenre.get(row.id) ?? 0,
      }))
    })
  }

  /* ---------------------------------------------------------------- writes */

  /**
   * Bumps the view counter and the popularity signal.
   *
   * `popularity` is a decayed running score: recent views weigh more, so the
   * "Trending" row does not calcify around all-time favourites.
   */
  async registerView(movieId: string): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE "Movie"
      SET "viewCount" = "viewCount" + 1,
          "popularity" = ("popularity" * 0.995) + 1
      WHERE "id" = ${movieId}
    `
    await this.cache.invalidatePrefix(CACHE_KEYS.trending)
  }

  async invalidate(): Promise<void> {
    await Promise.all([
      this.cache.invalidatePrefix(CACHE_KEYS.movieList),
      this.cache.invalidatePrefix(CACHE_KEYS.movieDetail),
      this.cache.invalidatePrefix(CACHE_KEYS.related),
      this.cache.invalidatePrefix(CACHE_KEYS.trending),
      this.cache.invalidatePrefix(CACHE_KEYS.search),
      this.cache.invalidatePrefix(CACHE_KEYS.genres),
    ])
  }

  /* --------------------------------------------------------------- mapping */

  toSummary(row: SummaryRow): MovieSummary {
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      originalTitle: row.originalTitle,
      year: row.year,
      duration: row.duration,
      ageRating: row.ageRating,
      posterUrl: row.posterUrl,
      rating: row.rating,
      type: row.type,
      genres: row.genres.map((link) => ({
        id: link.genre.id,
        name: link.genre.name,
        slug: link.genre.slug,
      })),
    }
  }

  static get summarySelect() {
    return summarySelect
  }

  percent(
    progressSeconds: number,
    durationSeconds: number | null,
    durationMinutes: number | null,
  ): number {
    const total = durationSeconds ?? (durationMinutes ? durationMinutes * 60 : null)
    if (!total || total <= 0) return 0
    return Math.min(100, Math.round((progressSeconds / total) * 100))
  }

  /** Merges the viewer's resume position into a list of summaries. */
  async attachProgress(items: MovieSummary[], viewerId: string): Promise<MovieSummary[]> {
    if (items.length === 0) return items
    const history = await this.prisma.watchHistory.findMany({
      where: { userId: viewerId, movieId: { in: items.map((item) => item.id) } },
      select: { movieId: true, progressSeconds: true, durationSeconds: true, completed: true },
    })
    const byMovie = new Map(history.map((row) => [row.movieId, row]))
    return items.map((item) => {
      const row = byMovie.get(item.id)
      if (!row) return item
      return {
        ...item,
        progress: {
          progressSeconds: row.progressSeconds,
          percent: this.percent(row.progressSeconds, row.durationSeconds, item.duration),
          completed: row.completed,
        },
      }
    })
  }

  /* --------------------------------------------------------------- private */

  private async cachedRow(
    name: string,
    limit: number,
    args: { where: Prisma.MovieWhereInput; orderBy: Prisma.MovieOrderByWithRelationInput[] },
  ): Promise<MovieSummary[]> {
    const rows = await this.cache.wrap(
      Cache.key(CACHE_KEYS.trending, name, limit),
      CACHE_TTL.trending,
      async () =>
        this.prisma.movie.findMany({
          where: args.where,
          orderBy: args.orderBy,
          take: limit,
          select: summarySelect,
        }),
    )
    return rows.map((row) => this.toSummary(row))
  }

  private buildWhere(query: CatalogQuery): Prisma.MovieWhereInput {
    const where: Prisma.MovieWhereInput = { status: 'PUBLISHED' }
    if (query.genre.length > 0) {
      where.genres = { some: { genre: { slug: { in: query.genre } } } }
    }
    if (query.yearFrom || query.yearTo) {
      where.year = {
        ...(query.yearFrom ? { gte: query.yearFrom } : {}),
        ...(query.yearTo ? { lte: query.yearTo } : {}),
      }
    }
    if (query.ratingFrom !== undefined) where.rating = { gte: query.ratingFrom }
    if (query.language) where.language = query.language
    if (query.ageRating) where.ageRating = query.ageRating
    if (query.type) where.type = query.type
    if (query.q) {
      where.OR = [
        { title: { contains: query.q, mode: 'insensitive' } },
        { originalTitle: { contains: query.q, mode: 'insensitive' } },
      ]
    }
    return where
  }

  private buildOrder(sort: CatalogQuery['sort']): Prisma.MovieOrderByWithRelationInput[] {
    switch (sort) {
      case 'newest':
        return [{ publishedAt: 'desc' }, { createdAt: 'desc' }]
      case 'rating':
        return [{ rating: 'desc' }, { viewCount: 'desc' }]
      case 'alphabetical':
        return [{ title: 'asc' }]
      case 'popular':
      default:
        return [{ popularity: 'desc' }, { viewCount: 'desc' }]
    }
  }
}
