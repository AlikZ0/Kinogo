/** Values shared by API, web and admin. Safe to import in the browser. */

export const APP_NAME = 'StreamBox'

export const PAGINATION = {
  defaultPerPage: 24,
  maxPerPage: 60,
} as const

export const SEARCH = {
  minQueryLength: 2,
  autocompleteLimit: 8,
  debounceMs: 300,
} as const

export const WATCH = {
  /** How often the player reports progress to the API. */
  progressIntervalSeconds: 15,
  /** Progress beyond this share of the runtime counts as "completed". */
  completedThreshold: 0.95,
  /** Below this share we do not show a "continue watching" entry. */
  minResumeSeconds: 30,
  /** Rewind slightly so the resume point feels natural. */
  resumeRewindSeconds: 5,
} as const

export const RECOMMENDATION_WEIGHTS = {
  genreMatch: 0.4,
  popularity: 0.3,
  rating: 0.2,
  recentActivity: 0.1,
} as const

export const CACHE_KEYS = {
  movieList: 'cache:movies:list',
  movieDetail: 'cache:movies:detail',
  related: 'cache:movies:related',
  genres: 'cache:genres',
  trending: 'cache:movies:trending',
  search: 'cache:search',
  dashboard: 'cache:admin:dashboard',
} as const

export const CACHE_TTL = {
  movieList: 120,
  movieDetail: 300,
  related: 600,
  genres: 3600,
  trending: 300,
  search: 60,
  dashboard: 60,
} as const

export const COOKIE_NAMES = {
  refreshToken: 'sb_refresh',
  /** Readable by JS on purpose — the double-submit CSRF partner cookie. */
  csrf: 'sb_csrf',
  consent: 'sb_consent',
  session: 'sb_sid',
} as const

/** Content languages offered by the catalogue filters. */
export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'ru', label: 'Русский' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
] as const

export const AGE_RATINGS = [
  { value: 'G', label: 'G — all ages' },
  { value: 'PG', label: 'PG — parental guidance' },
  { value: 'PG13', label: 'PG-13 — 13+' },
  { value: 'R', label: 'R — 17+' },
  { value: 'NC17', label: 'NC-17 — 18+' },
] as const
