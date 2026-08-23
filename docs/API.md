# API reference

Base URL: `http://localhost:4000` in development, `/api` behind Nginx.

## Conventions

- JSON in, JSON out. `Content-Type: application/json`.
- **Authentication**: `Authorization: Bearer <accessToken>`. The refresh token
  is an httpOnly cookie (`sb_refresh`) and is rotated on every use.
- **CSRF**: endpoints that accept the refresh cookie *as the only credential*
  (`/auth/refresh`, `/auth/logout`) require the double-submit header
  `X-CSRF-Token`, matching the readable `sb_csrf` cookie. Bearer-authenticated
  requests do not.
- **Consent**: send `X-Consent: analytics=1,advertising=0` (or the `sb_consent`
  cookie). Without advertising consent the API will not contact an ad network.
- **Session id**: send `X-Session-Id: <random>`. Only a salted hash is stored;
  it drives ad frequency capping and pseudonymous analytics.
- **Correlation**: send `X-Request-Id` to have it echoed and logged.

### Error envelope

Every failure looks the same:

```json
{
  "error": {
    "code": "PREMIUM_REQUIRED",
    "message": "This title requires a Premium subscription",
    "errorId": "3f9c…",
    "details": [{ "path": "password", "message": "…" }]
  }
}
```

`errorId` also appears in the server log. `details` is present for validation
failures. `stack` appears only outside production.

| Code | Status | Meaning |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Field-level problems in `details` |
| `INVALID_CREDENTIALS` | 401 | Wrong email or password |
| `TOKEN_INVALID` | 401 | Missing or expired access token |
| `REFRESH_INVALID` / `REFRESH_EXPIRED` | 401 | Refresh token unusable |
| `REFRESH_REUSED` | 401 | A rotated token was replayed — the family was revoked |
| `ACCOUNT_DISABLED` | 403 | Account deactivated |
| `PREMIUM_REQUIRED` | 403 | Title needs a Premium plan |
| `INSUFFICIENT_ROLE` | 403 | RBAC refusal |
| `CSRF_TOKEN_INVALID` | 403 | Missing or mismatched double-submit token |
| `NOT_FOUND` / `ROUTE_NOT_FOUND` | 404 | Resource or route |
| `EMAIL_TAKEN` | 409 | Registration conflict |
| `RATE_LIMITED` | 429 | Throttled; see `Retry-After` |
| `INTERNAL_ERROR` | 500 | Unexpected; correlate with `errorId` |

### Pagination

List endpoints accept `page` (≥1) and `perPage` (≤60) and return:

```json
{ "items": [], "meta": { "page": 1, "perPage": 24, "total": 50,
                          "totalPages": 3, "hasNext": true } }
```

### Rate limits

| Scope | Default |
| --- | --- |
| Global | `RATE_LIMIT_MAX` per `RATE_LIMIT_WINDOW` (300 / minute) |
| `/auth/*` | `AUTH_RATE_LIMIT_MAX` per minute (10) |
| `/search/autocomplete` | 120 / minute |
| `/watch/:id/progress` | 240 / minute (the player heartbeats) |
| `/ads/events`, `/analytics/events` | 300 / minute |
| `/health*` | exempt |

Buckets are keyed by user id when authenticated, otherwise by hashed IP.

---

## Health

| Method | Path | Description |
| --- | --- | --- |
| GET | `/health` | Liveness. Always 200 while the process is up. |
| GET | `/health/ready` | Readiness. 503 unless Postgres answers; Redis is reported but not fatal. |

---

## Authentication — `/auth`

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/auth/register` | — | Create an account. Requires `acceptTerms: true`. |
| POST | `/auth/login` | — | Sign in. |
| POST | `/auth/refresh` | cookie or body | Rotate the refresh token, issue a new access token. |
| POST | `/auth/logout` | cookie or body | Revoke this refresh token. |
| POST | `/auth/logout-all` | bearer | Revoke every session for the account. |
| GET | `/auth/me` | bearer | Current user. |
| PATCH | `/auth/me` | bearer | Update the display name. |
| POST | `/auth/change-password` | bearer | Change password; revokes all sessions. |
| POST | `/auth/forgot-password` | — | Always 200 — never reveals whether the account exists. |
| POST | `/auth/reset-password` | — | Consume a reset token. |
| POST | `/auth/verify-email` | — | Consume a verification token. |
| POST | `/auth/resend-verification` | bearer | Re-send the verification email (3 / 10 min). |

```http
POST /auth/register
{ "email": "a@b.co", "password": "Str0ngPassword!", "displayName": "Ann",
  "acceptTerms": true }

201
{ "user": { "id": "…", "email": "a@b.co", "role": "USER", "plan": "FREE",
            "isPremium": false, "emailVerified": false, "createdAt": "…" },
  "tokens": { "accessToken": "…", "refreshToken": "…", "expiresIn": 900 } }
```

Password policy: ≥10 characters with a lower-case letter, an upper-case letter
and a digit. Hashed with Argon2id.

---

## Catalogue

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/home` | optional | Every landing-page row in one request. `?genreRows=3` |
| GET | `/movies` | optional | Catalogue with filters and sorting |
| GET | `/movies/:idOrSlug` | optional | Detail; also records a view |
| GET | `/movies/:idOrSlug/related` | optional | Related titles. `?limit=12` |
| GET | `/genres` | — | Genres with published-title counts |
| GET | `/search` | optional | Full search. `?q=&page=&perPage=&type=` |
| GET | `/search/autocomplete` | — | Compact suggestions. `?q=&limit=8` |

`GET /movies` query parameters:

| Parameter | Type | Notes |
| --- | --- | --- |
| `genre` | csv of slugs | `?genre=drama,sci-fi` |
| `yearFrom`, `yearTo` | int | 1888 … current+5 |
| `ratingFrom` | 0–10 | |
| `language` | ISO code | |
| `ageRating` | `G`\|`PG`\|`PG13`\|`R`\|`NC17` | |
| `type` | `MOVIE`\|`SERIES` | |
| `sort` | `popular`\|`newest`\|`rating`\|`alphabetical` | default `popular` |
| `q` | string | title / original title |

Only `PUBLISHED` titles are ever returned. Authenticated requests also carry the
viewer's resume `progress` on each item.

---

## Playback — `/watch`

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/watch/:movieId` | optional | Playback ticket. `?episodeId=` for series |
| POST | `/watch/:movieId/progress` | bearer | Progress heartbeat |

```json
{
  "playback": {
    "movieId": "…", "title": "…",
    "hlsUrl": "https://cdn…/master.m3u8?expires=…&md5=…",
    "fallbackUrl": null,
    "drm": null,
    "expiresAt": "2026-08-23T06:00:00.000Z",
    "subtitles": [{ "language": "en", "label": "English", "url": "…", "default": true }],
    "qualities": [{ "quality": "Q1080", "label": "1080p", "height": 1080, "locked": true }],
    "maxQuality": "Q720",
    "startPositionSeconds": 1195,
    "duration": 6000,
    "adBreaks": [{ "offsetSeconds": 0, "type": "PREROLL", "placementId": "…" }],
    "nextEpisode": null
  }
}
```

`drm` is always `null`: StreamBox implements no DRM and no DRM circumvention.
`hlsUrl` is short-lived and signed — treat it as a credential.

Progress body: `{ progressSeconds, durationSeconds?, episodeId?, completed? }`.
Crossing 95 % of the runtime marks the title complete automatically.

---

## Library

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/history` | bearer | Watch history. `?completed=true\|false` |
| GET | `/history/continue` | bearer | "Continue watching" row |
| DELETE | `/history/:movieId` | bearer | Remove one entry |
| DELETE | `/history` | bearer | Clear everything |
| GET | `/favorites` | bearer | Saved titles |
| GET | `/favorites/ids` | bearer | Ids only (for cheap UI state) |
| POST | `/favorites/:movieId` | bearer | Add (idempotent) |
| DELETE | `/favorites/:movieId` | bearer | Remove |
| GET | `/recommendations` | optional | `?limit=20`; trending for anonymous visitors |

---

## Advertising — `/ads`

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/ads/:placement` | optional | Request a creative by slug or id |
| POST | `/ads/events` | optional | One event or `{ events: [...] }` (≤25) |
| GET | `/ads/placements/list` | — | Enabled placements + the effective policy |

```json
{ "ad": null, "reason": "premium" }
```

`reason` is always one of `ok`, `premium`, `disabled`, `frequency_capped`,
`no_consent`, `no_fill`, `unknown_placement` — the blank is always explained.

Event types: `AD_REQUEST`, `AD_LOADED`, `AD_IMPRESSION`, `AD_START`,
`AD_QUARTILE_25`, `AD_QUARTILE_50`, `AD_QUARTILE_75`, `AD_COMPLETE`, `AD_SKIP`,
`AD_CLICK`, `AD_ERROR`. `AD_REQUEST` and `AD_LOADED` are recorded server-side;
the rest come from the player.

---

## Consent — `/consent`

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/consent` | optional | Current state, whether consent is required, policy version |
| POST | `/consent` | optional | Record `{ analytics, advertising }`; also sets `sb_consent` |

---

## Analytics — `/analytics`

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/analytics/events` | optional | One event or `{ events: [...] }` (≤50) |

Types: `page_view`, `movie_view`, `watch_start`, `watch_progress`,
`watch_complete`, `favorite_add`, `favorite_remove`, `search`, `ad_impression`,
`ad_click`, `subscription_start`. `props` values must be primitives (string,
number, boolean, null) — objects are rejected so PII cannot ride along.

Without analytics consent the event is still counted, but every visitor-linked
field is stripped.

---

## Subscription — `/subscription`

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/subscription/plans` | — | Plan catalogue |
| GET | `/subscription` | bearer | Current subscription + plans |
| POST | `/subscription/checkout` | bearer | `{ plan, interval, successUrl?, cancelUrl? }` |
| POST | `/subscription/activate` | bearer | `{ sessionId }` — confirm and switch the plan on |
| POST | `/subscription/cancel` | bearer | Cancel at period end |
| POST | `/subscription/webhook` | signature | Provider webhook (raw body verified) |

Entitlement is carried in the access token, so a client must refresh (or re-log)
after activation. The API re-reads the authoritative plan every 30 s, so an
expiry takes effect quickly regardless.

---

## Admin — `/admin`

All routes require `Authorization` and at least **MODERATOR**. Destructive
routes and user administration require **ADMIN**. Every mutation writes an audit
entry.

| Method | Path | Role | Description |
| --- | --- | --- | --- |
| GET | `/admin/dashboard` | MODERATOR | Platform + advertising metrics. `?days=14` |
| GET | `/admin/ad-stats` | MODERATOR | Per-placement funnel. `?days=30&placementId=` |
| GET | `/admin/audit` | ADMIN | Audit log |
| GET | `/admin/movies` | MODERATOR | List. `?q=&status=&type=&sort=` |
| GET | `/admin/movies/:id` | MODERATOR | Full record with renditions and seasons |
| POST | `/admin/movies` | MODERATOR | Create |
| PATCH | `/admin/movies/:id` | MODERATOR | Update (the slug is never auto-rewritten) |
| POST | `/admin/movies/:id/publish` | MODERATOR | `{ publish: boolean }` |
| DELETE | `/admin/movies/:id` | ADMIN | Delete |
| GET/POST | `/admin/movies/:id/videos` | MODERATOR | List / add a rendition |
| PATCH/DELETE | `/admin/movies/:id/videos/:videoId` | MODERATOR | Update / remove |
| GET/POST | `/admin/genres` | MODERATOR | List / create |
| PATCH | `/admin/genres/:id` | MODERATOR | Update |
| DELETE | `/admin/genres/:id` | ADMIN | Delete |
| GET | `/admin/placements` | MODERATOR | Placements + effective policy + providers |
| POST | `/admin/placements` | MODERATOR | Create |
| PATCH | `/admin/placements/:id` | MODERATOR | Update (provider, enabled, config) |
| DELETE | `/admin/placements/:id` | ADMIN | Delete |
| GET | `/admin/users` | ADMIN | List. `?q=&role=&plan=` |
| GET | `/admin/users/:id` | ADMIN | Detail with recent subscriptions |
| PATCH | `/admin/users/:id` | ADMIN | Role, active flag, display name |
| POST | `/admin/uploads/:kind` | MODERATOR | `poster`\|`backdrop`\|`thumbnail`, multipart |

Guard rails enforced server-side: nobody may grant a role above their own, only
a SUPER_ADMIN may modify an admin-level account, and no one may deactivate
themselves. A role change or deactivation revokes that account's sessions
immediately.

---

## Generated assets — `/placeholder`

| Method | Path | Description |
| --- | --- | --- |
| GET | `/placeholder/poster.svg?t=&s=` | Deterministic poster artwork |
| GET | `/placeholder/backdrop.svg?t=` | Deterministic backdrop |
| GET | `/placeholder/subtitles.vtt?t=&lang=` | Demo WebVTT track |

Used so the demo catalogue ships no third-party artwork. Also a useful fallback
for a real catalogue with missing images.
