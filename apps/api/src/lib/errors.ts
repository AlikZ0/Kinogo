import { randomUUID } from 'node:crypto'

/**
 * Application error with a stable machine-readable code.
 *
 * `message` is always safe to show a user; anything sensitive belongs in
 * `internal`, which is logged but never serialised to the client.
 */
export class AppError extends Error {
  readonly statusCode: number
  readonly code: string
  readonly errorId: string
  readonly details?: Array<{ path: string; message: string }>
  readonly internal?: unknown
  readonly expose: boolean

  constructor(options: {
    statusCode: number
    code: string
    message: string
    details?: Array<{ path: string; message: string }>
    internal?: unknown
    cause?: unknown
  }) {
    super(options.message, { cause: options.cause })
    this.name = 'AppError'
    this.statusCode = options.statusCode
    this.code = options.code
    this.errorId = randomUUID()
    this.details = options.details
    this.internal = options.internal
    this.expose = options.statusCode < 500
  }
}

export const badRequest = (message: string, code = 'BAD_REQUEST', details?: AppError['details']) =>
  new AppError({ statusCode: 400, code, message, details })

export const unauthorized = (message = 'Authentication required', code = 'UNAUTHORIZED') =>
  new AppError({ statusCode: 401, code, message })

export const forbidden = (message = 'You do not have access to this resource', code = 'FORBIDDEN') =>
  new AppError({ statusCode: 403, code, message })

export const notFound = (resource = 'Resource', code = 'NOT_FOUND') =>
  new AppError({ statusCode: 404, code, message: `${resource} not found` })

export const conflict = (message: string, code = 'CONFLICT') =>
  new AppError({ statusCode: 409, code, message })

export const tooManyRequests = (message = 'Too many requests, please slow down') =>
  new AppError({ statusCode: 429, code: 'RATE_LIMITED', message })

export const internalError = (internal?: unknown, message = 'Something went wrong on our side') =>
  new AppError({ statusCode: 500, code: 'INTERNAL_ERROR', message, internal })

export const serviceUnavailable = (service: string, internal?: unknown) =>
  new AppError({
    statusCode: 503,
    code: 'SERVICE_UNAVAILABLE',
    message: `${service} is temporarily unavailable`,
    internal,
  })
