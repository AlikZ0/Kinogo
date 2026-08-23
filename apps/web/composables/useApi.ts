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
