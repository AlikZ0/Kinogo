import type { FastifyPluginAsync } from 'fastify'
import type { Prisma } from '@prisma/client'
import {
  movieCreateSchema,
  movieListQuerySchema,
  movieUpdateSchema,
  videoUpsertSchema,
} from '@streambox/validation'
import { z } from 'zod'
import { badRequest, notFound } from '../../lib/errors.js'
import { uniqueSlug } from '../../lib/slug.js'

/**
 * `/admin/movies` — catalogue management.
 *
 * Every mutation writes an audit entry and invalidates the public caches, so
 * an editor's change is visible immediately and attributable afterwards.
 */
const adminMovieRoutes: FastifyPluginAsync = async (app) => {
  const ctx = app.ctx
  const { prisma } = ctx

  const afterWrite = async (
    action: string,
    movieId: string,
    actorId: string,
    meta: Record<string, unknown> = {},
  ) => {
    ctx.services.audit.record({ actorId, action, entity: 'Movie', entityId: movieId, meta })
    await Promise.all([
      ctx.services.movies.invalidate(),
      ctx.services.admin.invalidateDashboard(),
    ])
  }

  app.get('/', async (request) => {
    const query = movieListQuerySchema.parse(request.query)
    const where: Prisma.MovieWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.q
        ? {
            OR: [
              { title: { contains: query.q, mode: 'insensitive' } },
              { originalTitle: { contains: query.q, mode: 'insensitive' } },
              { slug: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    }
    const orderBy: Prisma.MovieOrderByWithRelationInput =
      query.sort === 'title'
        ? { title: 'asc' }
        : query.sort === 'views'
          ? { viewCount: 'desc' }
          : query.sort === 'newest'
            ? { createdAt: 'desc' }
            : { updatedAt: 'desc' }

    const [items, total] = await Promise.all([
      prisma.movie.findMany({
        where,
        orderBy,
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
        include: {
          genres: { include: { genre: { select: { id: true, name: true, slug: true } } } },
          _count: { select: { videos: true } },
        },
      }),
      prisma.movie.count({ where }),
    ])

    return {
      items: items.map((movie) => ({
        ...movie,
        genres: movie.genres.map((link) => link.genre),
        videoCount: movie._count.videos,
      })),
      meta: {
        page: query.page,
        perPage: query.perPage,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.perPage)),
        hasNext: query.page * query.perPage < total,
      },
    }
  })

  app.get<{ Params: { id: string } }>('/:id', async (request) => {
    const movie = await prisma.movie.findUnique({
      where: { id: request.params.id },
      include: {
        genres: { include: { genre: true } },
        videos: { orderBy: { quality: 'asc' } },
        seasons: { orderBy: { number: 'asc' }, include: { episodes: { orderBy: { number: 'asc' } } } },
      },
    })
    if (!movie) throw notFound('Movie')
    return { movie: { ...movie, genres: movie.genres.map((link) => link.genre) } }
  })

  app.post('/', async (request, reply) => {
    const input = movieCreateSchema.parse(request.body)
    const slug = await uniqueSlug(input.slug ?? input.title, async (candidate) =>
      Boolean(await prisma.movie.findUnique({ where: { slug: candidate }, select: { id: true } })),
    )

    const movie = await prisma.movie.create({
      data: {
        ...toMovieData(input),
        slug,
        publishedAt: input.status === 'PUBLISHED' ? new Date() : null,
        genres: {
          create: input.genreIds.map((genreId) => ({ genreId })),
        },
      },
    })

    await afterWrite('movie.create', movie.id, request.auth!.userId, { title: movie.title })
    return reply.status(201).send({ movie })
  })

  app.patch<{ Params: { id: string } }>('/:id', async (request) => {
    const input = movieUpdateSchema.parse(request.body)
    const existing = await prisma.movie.findUnique({ where: { id: request.params.id } })
    if (!existing) throw notFound('Movie')

    const slug =
      input.slug && input.slug !== existing.slug
        ? await uniqueSlug(input.slug, async (candidate) =>
            Boolean(
              await prisma.movie.findFirst({
                where: { slug: candidate, id: { not: existing.id } },
                select: { id: true },
              }),
            ),
          )
        : undefined

    const movie = await prisma.movie.update({
      where: { id: existing.id },
      data: {
        ...toMovieData(input),
        ...(slug ? { slug } : {}),
        ...(input.status === 'PUBLISHED' && existing.status !== 'PUBLISHED'
          ? { publishedAt: existing.publishedAt ?? new Date() }
          : {}),
        ...(input.genreIds
          ? {
              genres: {
                deleteMany: {},
                create: input.genreIds.map((genreId) => ({ genreId })),
              },
            }
          : {}),
      },
    })

    await afterWrite('movie.update', movie.id, request.auth!.userId, { fields: Object.keys(input) })
    return { movie }
  })

  app.post<{ Params: { id: string }; Body: unknown }>('/:id/publish', async (request) => {
    const { publish } = z.object({ publish: z.boolean().default(true) }).parse(request.body ?? {})
    const movie = await prisma.movie.update({
      where: { id: request.params.id },
      data: {
        status: publish ? 'PUBLISHED' : 'DRAFT',
        publishedAt: publish ? new Date() : null,
      },
    })
    await afterWrite(publish ? 'movie.publish' : 'movie.unpublish', movie.id, request.auth!.userId)
    return { movie }
  })

  app.delete<{ Params: { id: string } }>('/:id', {
    preHandler: app.requireRole('ADMIN'),
  }, async (request) => {
    const movie = await prisma.movie.delete({ where: { id: request.params.id } })
    await afterWrite('movie.delete', movie.id, request.auth!.userId, { title: movie.title })
    return { success: true }
  })

  /* ---------------------------------------------------------------- videos */

  app.get<{ Params: { id: string } }>('/:id/videos', async (request) => ({
    items: await prisma.video.findMany({
      where: { movieId: request.params.id },
      orderBy: { quality: 'asc' },
    }),
  }))

  app.post<{ Params: { id: string } }>('/:id/videos', async (request, reply) => {
    const input = videoUpsertSchema.parse(request.body)
    const movie = await prisma.movie.findUnique({
      where: { id: request.params.id },
      select: { id: true },
    })
    if (!movie) throw notFound('Movie')
    if (!input.hlsUrl && !input.playbackUrl && !input.externalId) {
      throw badRequest(
        'Provide an HLS URL, a progressive URL, or a provider asset id',
        'VIDEO_SOURCE_REQUIRED',
      )
    }

    const video = await prisma.video.create({
      data: {
        movieId: movie.id,
        provider: input.provider,
        externalId: input.externalId ?? null,
        playbackUrl: input.playbackUrl ?? null,
        hlsUrl: input.hlsUrl ?? null,
        quality: input.quality,
        language: input.language,
        subtitles: input.subtitles,
        isActive: input.isActive,
        requiredPlan: input.requiredPlan,
      },
    })

    await afterWrite('video.create', movie.id, request.auth!.userId, { quality: input.quality })
    return reply.status(201).send({ video })
  })

  app.patch<{ Params: { id: string; videoId: string } }>(
    '/:id/videos/:videoId',
    async (request) => {
      const input = videoUpsertSchema.partial().parse(request.body)
      const video = await prisma.video.update({
        where: { id: request.params.videoId },
        data: {
          ...(input.provider ? { provider: input.provider } : {}),
          ...(input.externalId !== undefined ? { externalId: input.externalId ?? null } : {}),
          ...(input.playbackUrl !== undefined ? { playbackUrl: input.playbackUrl ?? null } : {}),
          ...(input.hlsUrl !== undefined ? { hlsUrl: input.hlsUrl ?? null } : {}),
          ...(input.quality ? { quality: input.quality } : {}),
          ...(input.language ? { language: input.language } : {}),
          ...(input.subtitles ? { subtitles: input.subtitles } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.requiredPlan ? { requiredPlan: input.requiredPlan } : {}),
        },
      })
      await afterWrite('video.update', request.params.id, request.auth!.userId)
      return { video }
    },
  )

  app.delete<{ Params: { id: string; videoId: string } }>(
    '/:id/videos/:videoId',
    async (request) => {
      await prisma.video.delete({ where: { id: request.params.videoId } })
      await afterWrite('video.delete', request.params.id, request.auth!.userId)
      return { success: true }
    },
  )
}

/** Maps validated input onto Prisma columns (slug/genres handled separately). */
function toMovieData(input: Record<string, unknown>) {
  const data: Prisma.MovieUncheckedUpdateInput & Prisma.MovieUncheckedCreateInput = {} as never
  const assign = <K extends string>(key: K) => {
    if (input[key] !== undefined) (data as Record<string, unknown>)[key] = input[key]
  }
  assign('title')
  assign('originalTitle')
  assign('description')
  assign('year')
  assign('duration')
  assign('ageRating')
  assign('posterUrl')
  assign('backdropUrl')
  assign('trailerUrl')
  assign('rating')
  assign('language')
  assign('type')
  assign('status')
  assign('licenseNote')
  // `slug` is never derived here — callers resolve it through `uniqueSlug` so
  // an existing public URL is not silently rewritten by a title edit.
  return data
}

export default adminMovieRoutes
