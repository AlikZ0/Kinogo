/** Parses `15m`, `30d`, `12h`, `45s`, `500ms` (or a raw number of seconds). */
const UNITS: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
  w: 604_800_000,
}

export function parseDurationMs(value: string, fallbackMs = 900_000): number {
  const match = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)?$/i.exec(value.trim())
  if (!match) return fallbackMs
  const amount = Number.parseFloat(match[1]!)
  const unit = (match[2] ?? 's').toLowerCase()
  const multiplier = UNITS[unit] ?? 1000
  const result = amount * multiplier
  return Number.isFinite(result) && result > 0 ? result : fallbackMs
}

export const parseDurationSeconds = (value: string, fallbackSeconds = 900): number =>
  Math.round(parseDurationMs(value, fallbackSeconds * 1000) / 1000)
