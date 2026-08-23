import { randomUUID } from 'node:crypto'
import fp from 'fastify-plugin'
import { Prisma } from '@prisma/client'
import { ZodError } from 'zod'
import type { ApiErrorBody } from '@streambox/types'
import { AppError } from '../lib/errors.js'

/**
 * Single error funnel.
 *
 * Clients always receive `{ error: { code, message, errorId, details? } }`.
 * Stack traces are attached only outside production; the full error is always
 * logged with the same `errorId` so support can correlate a user report.
 */
export default fp(
  async (app) => {
    const isProd = app.ctx.env.NODE_ENV === 'production'

    app.setNotFoundHandler(async (request, reply) => {
      const body: ApiErrorBody = {
        error: {
          code: 'ROUTE_NOT_FOUND',
          message: `Route ${request.method} ${request.url} does not exist`,
          errorId: String(request.id),
        },
      }
      return reply.status(404).send(body)
    })

    app.setErrorHandler(async (error, request, reply) => {
      const errorId = error instanceof AppError ? error.errorId : randomUUID()

      if (error instanceof ZodError) {
        request.log.info({ errorId, issues: error.issues }, 'validation failed')
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Some fields need attention',
            errorId,
            details: error.issues.map((issue) => ({
              path: issue.path.join('.'),
              message: issue.message,
            })),
          },
        } satisfies ApiErrorBody)
      }

      if (error instanceof AppError) {
        const log = error.statusCode >= 500 ? request.log.error : request.log.info
        log.call(
          request.log,
          { errorId, code: error.code, internal: error.internal, stack: error.stack },
          error.message,
        )
        return reply.status(error.statusCode).send({
          error: {
            code: error.code,
            message: error.message,
            errorId,
            ...(error.details ? { details: error.details } : {}),
            ...(isProd || error.statusCode < 500 ? {} : { stack: error.stack }),
          },
        } satisfies ApiErrorBody)
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        // P2002 unique violation / P2025 record not found are user-visible.
        if (error.code === 'P2002') {
          return reply.status(409).send({
            error: { code: 'CONFLICT', message: 'That value is already taken', errorId },
          } satisfies ApiErrorBody)
        }
        if (error.code === 'P2025') {
          return reply.status(404).send({
            error: { code: 'NOT_FOUND', message: 'Resource not found', errorId },
          } satisfies ApiErrorBody)
        }
      }

      // Fastify's own validation / rate-limit errors carry a statusCode.
      const failure = error as Error & { statusCode?: number; code?: string }
      const statusCode = failure.statusCode ?? 500
      if (statusCode < 500) {
        request.log.info({ errorId, err: failure.message }, 'request rejected')
        return reply.status(statusCode).send({
          error: {
            code: failure.code ?? 'BAD_REQUEST',
            message: failure.message,
            errorId,
          },
        } satisfies ApiErrorBody)
      }

      request.log.error({ errorId, err: failure, stack: failure.stack }, 'unhandled error')
      return reply.status(500).send({
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Something went wrong on our side',
          errorId,
          ...(isProd ? {} : { stack: failure.stack }),
        },
      } satisfies ApiErrorBody)
    })
  },
  { name: 'errors', dependencies: ['context'] },
)
