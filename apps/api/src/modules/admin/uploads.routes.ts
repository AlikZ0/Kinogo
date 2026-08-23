import type { FastifyPluginAsync } from 'fastify'
import { randomToken } from '../../lib/crypto.js'
import { badRequest } from '../../lib/errors.js'

/** Image kinds the panel can upload, with their size budgets. */
const KINDS = {
  poster: { maxBytes: 3 * 1024 * 1024, folder: 'posters' },
  backdrop: { maxBytes: 8 * 1024 * 1024, folder: 'backdrops' },
  thumbnail: { maxBytes: 2 * 1024 * 1024, folder: 'thumbnails' },
} as const

const ALLOWED_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
}

/**
 * `/admin/uploads/:kind` — artwork upload through the StorageProvider.
 *
 * Only images pass through the API. Video masters are ingested directly by the
 * video provider, so Node never proxies large media.
 */
const uploadRoutes: FastifyPluginAsync = async (app) => {
  const ctx = app.ctx

  app.post<{ Params: { kind: string } }>('/:kind', async (request) => {
    const kind = KINDS[request.params.kind as keyof typeof KINDS]
    if (!kind) throw badRequest('Unknown upload kind', 'UNKNOWN_UPLOAD_KIND')

    const file = await request.file({ limits: { fileSize: kind.maxBytes, files: 1 } })
    if (!file) throw badRequest('No file was provided', 'FILE_REQUIRED')

    const extension = ALLOWED_TYPES[file.mimetype]
    if (!extension) {
      throw badRequest('Only JPEG, PNG, WebP and AVIF images are accepted', 'UNSUPPORTED_MEDIA_TYPE')
    }

    const buffer = await file.toBuffer()
    if (buffer.byteLength > kind.maxBytes) {
      throw badRequest(
        `File exceeds the ${Math.round(kind.maxBytes / 1024 / 1024)}MB limit`,
        'FILE_TOO_LARGE',
      )
    }

    const key = `${kind.folder}/${randomToken(12)}.${extension}`
    const stored = await ctx.providers.storage.put(key, buffer, file.mimetype)

    ctx.services.audit.record({
      actorId: request.auth!.userId,
      action: 'upload.create',
      entity: 'Asset',
      entityId: key,
      meta: { bytes: buffer.byteLength, mimetype: file.mimetype, provider: ctx.providers.storage.name },
    })

    return { asset: stored }
  })
}

export default uploadRoutes
