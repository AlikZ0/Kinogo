import type { PrismaClient, Prisma } from '@prisma/client'
import type { Env } from '@streambox/config/env'
import { WATCH, planByName } from '@streambox/config'
import type {
  MovieSummary,
  Paginated,
  PlaybackResponse,
  SubscriptionPlan,
  VideoQuality,
  WatchHistoryItem,
} from '@streambox/types'
import type { ProgressInput } from '@streambox/validation'
import { Cache } from '../lib/cache.js'
import { forbidden, notFound } from '../lib/errors.js'
import type { VideoAsset, VideoProvider } from '../providers/video/index.js'
import { qualityRank } from '../providers/video/index.js'
import { MovieService } from './MovieService.js'
import type { AnalyticsService } from './AnalyticsService.js'

export interface Viewer {
  id: string | null
  plan: SubscriptionPlan
  /** Pseudonymous request identity, bound into signed playback URLs. */
  clientHash?: string | null
  sessionHash?: string | null
  consent?: { analytics: boolean; advertising: boolean }
}

export class WatchService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly video: VideoProvider,
    private readonly cache: Cache,
    private readonly env: Env,
    private readonly analytics: AnalyticsService,
  ) {}

  /**
   * Resolves everything the player needs.
   *
   * The signed manifest URL is produced here, server-side, from the provider's
   * credentials — the browser only ever receives a short-lived URL.
   */
  async getPlayback(
    movieIdOrSlug: string,
    viewer: Viewer,
    options: { episodeId?: string } = {},
  ): Promise<PlaybackResponse> {
    const movie = await this.prisma.movie.findFirst({
      where: { OR: [{ id: movieIdOrSlug }, { slug: movieIdOrSlug }], status: 'PUBLISHED' },
      select: {
        id: true,
        slug: true,
        title: true,
        duration: true,
        type: true,
        seasons: {
          orderBy: { number: 'asc' },
          select: {
            id: true,
            number: true,
            episodes: {
              orderBy: { number: 'asc' },
              select: { id: true, number: true, title: true, duration: true },
            },
          },
        },
      },
    })
    if (!movie) throw notFound('Movie')

    /*
     * A series streams episode-scoped renditions; a film streams the ones
     * attached directly to the title. Without an explicit episode we start at
     * the first one, which is what "Watch" on a series page means.
     */
    const firstEpisodeId = movie.seasons.flatMap((season) => season.episodes)[0]?.id ?? null
    const targetEpisodeId =
      options.episodeId ?? (movie.type === 'SERIES' ? firstEpisodeId : null)

    const videos = await this.prisma.video.findMany({
      where: { movieId: movie.id, isActive: true, episodeId: targetEpisodeId },
      orderBy: { quality: 'desc' },
    })

    const assets: VideoAsset[] = videos.map((video) => ({
      id: video.id,
      movieId: video.movieId,
      episodeId: video.episodeId,
      provider: video.provider,
      externalId: video.externalId,
      playbackUrl: video.playbackUrl,
      hlsUrl: video.hlsUrl,
      quality: video.quality,
      language: video.language,
      subtitles: video.subtitles,
      requiredPlan: video.requiredPlan,
    }))
    if (assets.length === 0) throw notFound('Playable video')

    const maxQuality = this.maxQualityFor(viewer.plan)
    const request = {
      assets,
      movieId: movie.id,
      episodeId: targetEpisodeId,
      userId: viewer.id,
      plan: viewer.plan,
      maxQuality,
      clientHash: viewer.clientHash ?? null,
    }

    // Reject a request for a rendition the plan does not include, rather than
    // silently downgrading — the client shows an upgrade prompt instead.
    if (!assets.some((asset) => asset.requiredPlan === 'FREE' || viewer.plan === 'PREMIUM')) {
      throw forbidden('This title requires a Premium subscription', 'PREMIUM_REQUIRED')
    }

    const [ticket, subtitles, qualities] = await Promise.all([
      this.video.getPlaybackUrl(request),
      this.video.getSubtitles(request),
      this.video.getAvailableQualities(request),
    ])

    const history = viewer.id
      ? await this.prisma.watchHistory.findUnique({
          where: { userId_movieId: { userId: viewer.id, movieId: movie.id } },
        })
      : null

    const startPositionSeconds =
      history && !history.completed && history.progressSeconds > WATCH.minResumeSeconds
        ? Math.max(0, history.progressSeconds - WATCH.resumeRewindSeconds)
        : 0

    return {
      movieId: movie.id,
      title: movie.title,
      hlsUrl: ticket.hlsUrl,
      fallbackUrl: ticket.fallbackUrl,
      drm: null,
      expiresAt: ticket.expiresAt.toISOString(),
      subtitles,
      qualities,
      maxQuality,
      startPositionSeconds,
      duration: movie.duration ? movie.duration * 60 : null,
      // Filled in by the route from AdService, which owns the ad policy.
      adBreaks: [],
      nextEpisode: this.findNextEpisode(movie.seasons, targetEpisodeId, movie.slug),
    }
  }

  /** Highest rendition the plan allows (also enforced by the provider). */
  maxQualityFor(plan: SubscriptionPlan): VideoQuality {
    return planByName(plan).maxQuality
  }

  /* -------------------------------------------------------------- progress */

  async saveProgress(
    userId: string,
    movieIdOrSlug: string,
    input: ProgressInput,
    viewer: Viewer,
  ): Promise<WatchHistoryItem> {
    const movie = await this.prisma.movie.findFirst({
      where: { OR: [{ id: movieIdOrSlug }, { slug: movieIdOrSlug }], status: 'PUBLISHED' },
      select: MovieService.summarySelect,
    })
    if (!movie) throw notFound('Movie')

    const durationSeconds = input.durationSeconds ?? (movie.duration ? movie.duration * 60 : null)
    const completed =
      input.completed === true ||
      (durationSeconds !== null &&
        durationSeconds > 0 &&
        input.progressSeconds / durationSeconds >= WATCH.completedThreshold)

    const existing = await this.prisma.watchHistory.findUnique({
      where: { userId_movieId: { userId, movieId: movie.id } },
      select: { id: true, progressSeconds: true, completed: true },
    })

    const record = await this.prisma.watchHistory.upsert({
      where: { userId_movieId: { userId, movieId: movie.id } },
      create: {
        userId,
        movieId: movie.id,
        episodeId: input.episodeId ?? null,
        progressSeconds: Math.floor(input.progressSeconds),
        durationSeconds: durationSeconds ? Math.floor(durationSeconds) : null,
        completed,
      },
      update: {
        episodeId: input.episodeId ?? undefined,
        progressSeconds: Math.floor(input.progressSeconds),
        durationSeconds: durationSeconds ? Math.floor(durationSeconds) : undefined,
        completed,
      },
    })

    // First heartbeat for this title counts as a start; crossing the
    // completion threshold fires exactly once.
    if (!existing) {
      await this.analytics.track(
        {
          type: 'watch_start',
          userId,
          movieId: movie.id,
          sessionHash: viewer.sessionHash ?? null,
        },
        { consent: viewer.consent },
      )
    } else {
      await this.analytics.track(
        {
          type: 'watch_progress',
          userId,
          movieId: movie.id,
          sessionHash: viewer.sessionHash ?? null,
          props: { seconds: Math.floor(input.progressSeconds) },
        },
        { consent: viewer.consent },
      )
    }
    if (completed && !existing?.completed) {
      await this.analytics.track(
        {
          type: 'watch_complete',
          userId,
          movieId: movie.id,
          sessionHash: viewer.sessionHash ?? null,
        },
        { consent: viewer.consent },
      )
    }

    return {
      id: record.id,
      movie: this.summary(movie),
      progressSeconds: record.progressSeconds,
      percent: this.percent(record.progressSeconds, record.durationSeconds),
      completed: record.completed,
      updatedAt: record.updatedAt.toISOString(),
    }
  }

  async history(
    userId: string,
    options: { page: number; perPage: number; completed?: boolean },
  ): Promise<Paginated<WatchHistoryItem>> {
    const where: Prisma.WatchHistoryWhereInput = {
      userId,
      ...(options.completed === undefined ? {} : { completed: options.completed }),
      movie: { status: 'PUBLISHED' },
    }
    const skip = (options.page - 1) * options.perPage
    const [rows, total] = await Promise.all([
      this.prisma.watchHistory.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip,
        take: options.perPage,
        include: { movie: { select: MovieService.summarySelect } },
      }),
      this.prisma.watchHistory.count({ where }),
    ])

    return {
      items: rows.map((row) => ({
        id: row.id,
        movie: this.summary(row.movie),
        progressSeconds: row.progressSeconds,
        percent: this.percent(row.progressSeconds, row.durationSeconds),
        completed: row.completed,
        updatedAt: row.updatedAt.toISOString(),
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

  /** "Continue watching" row: started, not finished, most recent first. */
  async continueWatching(userId: string, limit: number): Promise<MovieSummary[]> {
    const rows = await this.prisma.watchHistory.findMany({
      where: {
        userId,
        completed: false,
        progressSeconds: { gt: WATCH.minResumeSeconds },
        movie: { status: 'PUBLISHED' },
      },
      orderBy: { updatedAt: 'desc' },
      take: limit,
      include: { movie: { select: MovieService.summarySelect } },
    })
    return rows.map((row) => ({
      ...this.summary(row.movie),
      progress: {
        progressSeconds: row.progressSeconds,
        percent: this.percent(row.progressSeconds, row.durationSeconds),
        completed: row.completed,
      },
    }))
  }

  async deleteHistoryEntry(userId: string, movieId: string): Promise<void> {
    await this.prisma.watchHistory.deleteMany({ where: { userId, movieId } })
  }

  async clearHistory(userId: string): Promise<number> {
    const result = await this.prisma.watchHistory.deleteMany({ where: { userId } })
    return result.count
  }

  /* --------------------------------------------------------------- private */

  private summary(row: Parameters<MovieService['toSummary']>[0]): MovieSummary {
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

  private percent(progressSeconds: number, durationSeconds: number | null): number {
    if (!durationSeconds || durationSeconds <= 0) return 0
    return Math.min(100, Math.round((progressSeconds / durationSeconds) * 100))
  }

  private findNextEpisode(
    seasons: Array<{
      id: string
      number: number
      episodes: Array<{ id: string; number: number; title: string; duration: number | null }>
    }>,
    currentEpisodeId: string | null,
    movieSlug: string,
  ): PlaybackResponse['nextEpisode'] {
    const flat = seasons.flatMap((season) =>
      season.episodes.map((episode) => ({ ...episode, seasonNumber: season.number })),
    )
    if (flat.length === 0) return null
    if (!currentEpisodeId) {
      const first = flat[0]!
      return { id: first.id, title: `S${first.seasonNumber}E${first.number} · ${first.title}`, slug: movieSlug }
    }
    const index = flat.findIndex((episode) => episode.id === currentEpisodeId)
    const next = index >= 0 ? flat[index + 1] : undefined
    if (!next) return null
    return {
      id: next.id,
      title: `S${next.seasonNumber}E${next.number} · ${next.title}`,
      slug: movieSlug,
    }
  }

  /** Exposed for tests: quality gating must never depend on client input. */
  static isQualityAllowed(quality: VideoQuality, plan: SubscriptionPlan): boolean {
    return qualityRank(quality) <= qualityRank(planByName(plan).maxQuality)
  }
}
