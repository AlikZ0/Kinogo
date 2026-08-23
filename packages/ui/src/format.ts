/** Presentation helpers shared by web and admin. Pure, no framework deps. */

export function formatDuration(minutesOrSeconds: number | null | undefined, unit: 'min' | 's' = 'min'): string {
  if (minutesOrSeconds == null || minutesOrSeconds <= 0) return '—'
  const totalMinutes = unit === 's' ? Math.round(minutesOrSeconds / 60) : Math.round(minutesOrSeconds)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) return `${minutes}m`
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`
}

/** `01:23:45` / `04:12` — used by the player timeline. */
export function formatTimecode(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m)
  return h > 0 ? `${h}:${mm}:${String(s).padStart(2, '0')}` : `${mm}:${String(s).padStart(2, '0')}`
}

export function formatCompactNumber(value: number | null | undefined): string {
  if (value == null) return '0'
  if (Math.abs(value) < 1000) return String(value)
  const units = [
    { limit: 1e9, suffix: 'B' },
    { limit: 1e6, suffix: 'M' },
    { limit: 1e3, suffix: 'K' },
  ]
  for (const unit of units) {
    if (Math.abs(value) >= unit.limit) {
      const scaled = value / unit.limit
      return `${scaled >= 10 ? Math.round(scaled) : scaled.toFixed(1)}${unit.suffix}`
    }
  }
  return String(value)
}

export function formatMoney(cents: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100)
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—'
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(date)
}

export const AGE_RATING_LABEL: Record<string, string> = {
  G: 'G',
  PG: 'PG',
  PG13: 'PG-13',
  R: 'R',
  NC17: 'NC-17',
}

export function ageRatingLabel(value: string | null | undefined): string {
  if (!value) return 'NR'
  return AGE_RATING_LABEL[value] ?? value
}

export function percentOf(progressSeconds: number, durationMinutes: number | null | undefined): number {
  if (!durationMinutes || durationMinutes <= 0) return 0
  const pct = (progressSeconds / (durationMinutes * 60)) * 100
  return Math.min(100, Math.max(0, Math.round(pct)))
}
