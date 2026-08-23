import type { $Fetch } from 'nitropack'

/** Typed accessor for the configured API client. */
export function useApi(): $Fetch {
  return useNuxtApp().$api as $Fetch
}

/**
 * Extracts the API's structured error into something a form can display.
 * The API always answers with `{ error: { code, message, details } }`.
 */
export interface ApiFailure {
  code: string
  message: string
  fields: Record<string, string>
}

/**
 * Real HTTP status behind a failed request.
 *
 * `useAsyncData`'s error is a NuxtError whose own `statusCode` defaults to 500,
 * so the transport status has to be recovered from the response (or from our
 * own error envelope) before it can be reported honestly.
 */
export function toApiStatus(error: unknown, fallback = 500): number {
  const candidate = error as {
    statusCode?: number
    response?: { status?: number }
    cause?: { response?: { status?: number }; statusCode?: number }
    data?: { error?: { code?: string } }
  }
  const status = candidate?.response?.status ?? candidate?.cause?.response?.status
  if (status) return status

  const code = candidate?.data?.error?.code
  if (code === 'NOT_FOUND' || code === 'ROUTE_NOT_FOUND') return 404

  const nuxtStatus = candidate?.statusCode ?? candidate?.cause?.statusCode
  return nuxtStatus && nuxtStatus !== 500 ? nuxtStatus : fallback
}

export function toApiFailure(error: unknown, fallback = 'Something went wrong'): ApiFailure {
  const data = (error as { data?: { error?: { code?: string; message?: string; details?: Array<{ path: string; message: string }> } } })?.data?.error
  const fields: Record<string, string> = {}
  for (const detail of data?.details ?? []) {
    if (detail.path) fields[detail.path] = detail.message
  }
  return {
    code: data?.code ?? 'UNKNOWN',
    message: data?.message ?? fallback,
    fields,
  }
}
