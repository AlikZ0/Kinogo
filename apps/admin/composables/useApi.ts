import type { $Fetch } from 'nitropack'

export function useApi(): $Fetch {
  return useNuxtApp().$api as $Fetch
}

export interface ApiFailure {
  code: string
  message: string
  fields: Record<string, string>
}

/** Normalises the API's `{ error: { code, message, details } }` envelope. */
export function toApiFailure(error: unknown, fallback = 'Something went wrong'): ApiFailure {
  const data = (
    error as {
      data?: {
        error?: {
          code?: string
          message?: string
          details?: Array<{ path: string; message: string }>
        }
      }
    }
  )?.data?.error
  const fields: Record<string, string> = {}
  for (const detail of data?.details ?? []) if (detail.path) fields[detail.path] = detail.message
  return { code: data?.code ?? 'UNKNOWN', message: data?.message ?? fallback, fields }
}
