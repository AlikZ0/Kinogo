import type { FastifyPluginAsync } from 'fastify'

/** `/genres` — the catalogue's genre taxonomy with published title counts. */
const genreRoutes: FastifyPluginAsync = async (app) => {
  app.get('/', async () => ({ items: await app.ctx.services.movies.genres() }))
}

export default genreRoutes
