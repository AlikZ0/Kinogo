import type { FastifyPluginAsync } from 'fastify'
import { genreCreateSchema, genreUpdateSchema } from '@streambox/validation'
import { notFound } from '../../lib/errors.js'
import { uniqueSlug } from '../../lib/slug.js'

/** `/admin/genres` — taxonomy management. */
const adminGenreRoutes: FastifyPluginAsync = async (app) => {
  const { prisma } = app.ctx
  const ctx = app.ctx

  app.get('/', async () => {
    const [items, counts] = await Promise.all([
      prisma.genre.findMany({ orderBy: [{ position: 'asc' }, { name: 'asc' }] }),
      prisma.movieGenre.groupBy({ by: ['genreId'], _count: { movieId: true } }),
    ])
    const byGenre = new Map(counts.map((row) => [row.genreId, row._count.movieId]))
    return { items: items.map((genre) => ({ ...genre, movieCount: byGenre.get(genre.id) ?? 0 })) }
  })

  app.post('/', async (request, reply) => {
    const input = genreCreateSchema.parse(request.body)
    const slug = await uniqueSlug(input.slug ?? input.name, async (candidate) =>
      Boolean(await prisma.genre.findUnique({ where: { slug: candidate }, select: { id: true } })),
    )
    const genre = await prisma.genre.create({
      data: { name: input.name, slug, description: input.description ?? null },
    })
    ctx.services.audit.record({
      actorId: request.auth!.userId,
      action: 'genre.create',
      entity: 'Genre',
      entityId: genre.id,
    })
    await ctx.services.movies.invalidate()
    return reply.status(201).send({ genre })
  })

  app.patch<{ Params: { id: string } }>('/:id', async (request) => {
    const input = genreUpdateSchema.parse(request.body)
    const existing = await prisma.genre.findUnique({ where: { id: request.params.id } })
    if (!existing) throw notFound('Genre')
    const genre = await prisma.genre.update({
      where: { id: existing.id },
      data: {
        ...(input.name ? { name: input.name } : {}),
        ...(input.slug ? { slug: input.slug } : {}),
        ...(input.description !== undefined ? { description: input.description ?? null } : {}),
      },
    })
    ctx.services.audit.record({
      actorId: request.auth!.userId,
      action: 'genre.update',
      entity: 'Genre',
      entityId: genre.id,
    })
    await ctx.services.movies.invalidate()
    return { genre }
  })

  app.delete<{ Params: { id: string } }>('/:id', {
    preHandler: app.requireRole('ADMIN'),
  }, async (request) => {
    await prisma.genre.delete({ where: { id: request.params.id } })
    ctx.services.audit.record({
      actorId: request.auth!.userId,
      action: 'genre.delete',
      entity: 'Genre',
      entityId: request.params.id,
    })
    await ctx.services.movies.invalidate()
    return { success: true }
  })
}

export default adminGenreRoutes
