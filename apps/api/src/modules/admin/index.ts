import type { FastifyPluginAsync } from 'fastify'
import dashboardRoutes from './dashboard.routes.js'
import adminMovieRoutes from './movies.routes.js'
import adminGenreRoutes from './genres.routes.js'
import adminUserRoutes from './users.routes.js'
import adminAdRoutes from './ads.routes.js'
import uploadRoutes from './uploads.routes.js'

/**
 * `/admin/*`
 *
 * MODERATOR is the floor for the whole surface (catalogue editing); individual
 * destructive routes raise the bar to ADMIN, and user administration adds its
 * own checks on top.
 */
const adminRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', app.authenticate)
  app.addHook('preHandler', app.requireRole('MODERATOR'))

  await app.register(dashboardRoutes)
  await app.register(adminMovieRoutes, { prefix: '/movies' })
  await app.register(adminGenreRoutes, { prefix: '/genres' })
  await app.register(adminAdRoutes, { prefix: '/placements' })
  await app.register(uploadRoutes, { prefix: '/uploads' })
  await app.register(
    async (scope) => {
      scope.addHook('preHandler', scope.requireRole('ADMIN'))
      await scope.register(adminUserRoutes)
    },
    { prefix: '/users' },
  )
}

export default adminRoutes
