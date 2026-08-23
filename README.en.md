# StreamBox

A production-shaped streaming platform: catalogue, search, HLS playback with an
advertising layer, accounts, favourites, watch history, recommendations, a
Premium subscription, an admin panel and first-party analytics.

This is a working application, not a mockup — every screen is backed by real
endpoints, a real database and real caching, and the whole subscribe → activate
→ ad-free-entitlement loop runs locally with no payment network.

_Русская версия: [README.md](README.md)_

> **Content licensing.** StreamBox streams only what the operator owns or is
> licensed to distribute. It contains no scraping, no DRM circumvention and no
> mechanism for acquiring third-party copies. Assets are referenced through the
> `VideoProvider` interface, and every title carries a licence/attribution note
> that is shown on its public page. The demo catalogue is _fictional placeholder
> metadata_ plus a handful of openly licensed sample streams — see
> [docs/VIDEO.md](docs/VIDEO.md) before pointing it at real content.

| Surface | Dev URL               | Stack                                              |
| ------- | --------------------- | -------------------------------------------------- |
| Web app | http://localhost:3000 | Nuxt 3, Vue 3, TypeScript, Pinia, Tailwind, HLS.js |
| API     | http://localhost:4000 | Fastify 5, TypeScript, Prisma, PostgreSQL, Redis   |
| Admin   | http://localhost:3001 | Nuxt 3 (SPA)                                       |

---

## Contents

- [Quick start](#quick-start)
- [Feature tour](#feature-tour)
- [Technology stack](#technology-stack)
- [Repository layout](#repository-layout)
- [Architecture](#architecture)
- [Provider abstractions](#provider-abstractions)
- [Environment variables](#environment-variables)
- [Database](#database)
- [Data model](#data-model)
- [API reference](#api-reference)
- [Pages and routes](#pages-and-routes)
- [Authentication and sessions](#authentication-and-sessions)
- [Roles and permissions](#roles-and-permissions)
- [Video and playback](#video-and-playback)
- [Advertising](#advertising)
- [Consent and privacy](#consent-and-privacy)
- [Premium subscriptions](#premium-subscriptions)
- [Search and recommendations](#search-and-recommendations)
- [Caching](#caching)
- [Analytics](#analytics)
- [SEO](#seo)
- [Admin panel](#admin-panel)
- [Mobile and UI](#mobile-and-ui)
- [Security](#security)
- [Observability](#observability)
- [Development](#development)
- [Script reference](#script-reference)
- [Testing](#testing)
- [Docker](#docker)
- [Production deployment](#production-deployment)
- [Demo accounts](#demo-accounts)
- [Troubleshooting](#troubleshooting)
- [Documentation](#documentation)

---

## Quick start

Requirements: **Node ≥ 20.11**, **pnpm ≥ 9**, **PostgreSQL 16**, **Redis 7**.
(Or just Docker — see [Docker](#docker).)

```bash
# 1. Dependencies
pnpm install

# 2. Configuration
cp .env.example .env
#    Generate real secrets:
#      openssl rand -base64 48   → JWT_SECRET, JWT_REFRESH_SECRET,
#                                  COOKIE_SECRET, VIDEO_SIGNING_KEY, ANALYTICS_SALT

# 3. Postgres + Redis (skip if you run your own)
docker compose -f docker-compose.dev.yml up -d

# 4. Schema and demo data
pnpm db:migrate
pnpm db:seed

# 5. Run everything with hot reload
pnpm dev
```

Then open http://localhost:3000 (site), http://localhost:3001 (admin),
http://localhost:4000/health (API).

`pnpm dev` runs all three apps in parallel. To run one:

```bash
pnpm dev:api     # Fastify on :4000
pnpm dev:web     # Nuxt on :3000
pnpm dev:admin   # Nuxt on :3001
```

**What the seed gives you:** 50 titles (44 films + 6 series with seasons and
episodes), 10 genres, 4 renditions per asset, 10 users across all four roles, 5
subscriptions in different states, 7 ad placements and roughly two weeks of
telemetry so the admin dashboard has real charts on first load.

---

## Feature tour

### Catalogue and discovery

- Home page with a hero title and curated rows (trending, newest, by genre).
- Catalogue with filters (genre, year, language, age rating), four sort orders
  (`popular`, `newest`, `rating`, `alphabetical`) and cursor-friendly paging.
  Every filter is reflected in the URL, so any view is shareable and
  server-rendered.
- Full-text search with a debounced input, an autocomplete overlay in the
  header, and a dedicated results page. Backed by PostgreSQL `pg_trgm`
  trigram indexes rather than `LIKE` scans.
- Title pages with synopsis, year, age rating, duration, language, genres, the
  licence/attribution note, related titles and JSON-LD for search engines.

### Playback

- Adaptive HLS with a 360p/480p/720p/1080p ladder; 1080p is Premium-only and
  the cap is enforced both server-side (the manifest omits it) and client-side
  (`autoLevelCapping`).
- HLS.js everywhere except Apple platforms, which get native HLS.
- Resume-where-you-left-off from server-side watch history, throttled progress
  reporting, and a completion threshold that marks a title watched.
- Quality selector, volume, seek, fullscreen, keyboard shortcuts and a
  locked-quality affordance that explains _why_ 1080p is unavailable.
- Playback is authorised per request: the API issues a short-lived signed CDN
  URL. Video bytes never pass through Node.

### Accounts

- Register / sign in / sign out, plus sign-out-everywhere.
- Email verification and password reset (links printed to the API log in
  development).
- Live password-policy feedback as you type.
- Profile editing and password change.
- Favourites and watch history, both server-persisted, with a "continue
  watching" row.
- Post-sign-in redirect back to wherever the visitor came from.

### Monetisation

- Free ad-supported tier and a Premium ad-free tier, with monthly or yearly
  billing (yearly priced at roughly two months free).
- Five ad placement types, an eleven-event IAB-style funnel, and frequency
  capping that is enforced server-side.
- Premium removes advertising entirely and unlocks 1080p.

### Operations

- Admin panel: dashboard, catalogue CRUD, publish/archive, renditions, genres,
  ad placements with per-placement frequency overrides, user and role
  management, and an audit log.
- First-party analytics with eleven event types, pseudonymised at rest.
- Structured request logging with a correlation id on every line.

---

## Technology stack

| Layer                    | Choice            | Version    | Why                                                |
| ------------------------ | ----------------- | ---------- | -------------------------------------------------- |
| Frontend framework       | Nuxt / Vue        | 3.15 / 3.5 | SSR for SEO and first paint, file-based routing    |
| State                    | Pinia             | 4.0        | Setup stores, typed, SSR-aware                     |
| Styling                  | Tailwind CSS      | 3.4        | Shared preset in `packages/ui`                     |
| Player                   | HLS.js            | 1.5        | ABR where the browser has no native HLS            |
| Utilities                | VueUse            | 12.0       | Debounce, media queries, intersection observers    |
| API framework            | Fastify           | 5.2        | Plugin encapsulation, schema-first, fast           |
| ORM                      | Prisma            | 6.2        | Typed queries, migration history                   |
| Database                 | PostgreSQL        | 16         | Trigram search, partial and covering indexes       |
| Cache                    | Redis (ioredis)   | 7 / 5.4    | Response cache, rate limits, ad frequency counters |
| Validation               | Zod               | 3.24       | One schema shared by the API and the forms         |
| Passwords                | `@node-rs/argon2` | 2.0        | Argon2id, native speed                             |
| Language                 | TypeScript        | 5.7        | `strict` everywhere                                |
| Unit / integration tests | Vitest            | 2.1        | Integration tests hit real Postgres and Redis      |
| Browser tests            | Playwright        | 1.49       | Desktop and mobile projects                        |
| Edge                     | Nginx             | —          | Routing, caching, signed video URLs                |

---

## Repository layout

```
apps/
  api/                 Fastify REST API
    prisma/            schema, migrations, seed
    src/
      modules/         route handlers, grouped by resource
      services/        business logic (no framework types)
      providers/       video, ads, payment, analytics, storage, mail
      plugins/         context, logging, security, identity, auth, errors
      lib/             errors, crypto, password, cache, slug, duration
    tests/             unit + integration (Vitest, real Postgres/Redis)
  web/                 public Nuxt app (SSR)
    components/        player, catalogue, consent, layout
    composables/       api client, player engine, ads, analytics, session
    stores/            auth, consent
    server/routes/     sitemap.xml, robots.txt
    tests/             unit + Playwright e2e
  admin/               admin panel (SPA)

packages/
  types/               isomorphic enums + API DTO contracts
  config/              validated server env, ad policy, plan catalogue
  validation/          Zod schemas shared by API and forms
  ui/                  Tailwind preset, base CSS, shared components

infra/
  docker/              Dockerfiles + API entrypoint
  nginx/               edge config (routing, caching, signed video URLs)

docs/                  architecture, API, database, deployment, ads, video,
                       security, privacy
scripts/               operational helpers
```

The dependency direction is strictly one-way: `apps → packages`. Services never
import Fastify types, and providers never import services — which is what makes
the external integrations swappable.

The shared packages are consumed **as source** through their `exports` maps, so
there is no build step to run before `pnpm dev` and no stale `dist/` to debug.
`@streambox/ui` is listed in Nuxt's `build.transpile` and aliased in Vite.

---

## Architecture

```
Browser
  │
  ├── Nuxt SSR (:3000) ── server-renders catalogue pages, edge-cacheable
  │        │
  │        └── useApi() ─────────────┐
  │                                  │
  └── XHR / fetch ───────────────────┤
                                     ▼
                          Fastify API (:4000)
                                     │
        ┌────────────────┬───────────┼───────────┬────────────────┐
        ▼                ▼           ▼           ▼                ▼
   PostgreSQL         Redis      Providers   Analytics        Audit log
   (Prisma)        (cache, rate  (video, ads, payment, mail, storage)
                    limits, ad
                    frequency)
                                     │
                                     ▼
                        signed URL ──► CDN / nginx ──► object storage
                                       (video bytes never touch Node)
```

### Request lifecycle

Every API request passes through the same ordered plugin chain:

1. **context** — assigns a `requestId`, starts the duration timer.
2. **logging** — structured request/response lines.
3. **security** — Helmet headers, CORS allow-list, cookie parsing, rate
   limiting, CSRF double-submit check on state-changing verbs.
4. **identity** — resolves a pseudonymous session id and the consent state from
   the request header or cookie, for visitors who are not signed in.
5. **auth** — verifies the JWT access token when present and decorates the
   request with the user and role.
6. **route handler** — validates input with Zod, delegates to a service.
7. **errors** — maps thrown errors to a stable envelope and attaches an
   `errorId` that also appears in the log line.

### Layering rules

- **Modules** (routes) own HTTP: parsing, status codes, cookies. They contain
  no business rules.
- **Services** own business rules and are framework-free — they take plain
  arguments and a Prisma client, which is what makes them unit-testable.
- **Providers** own the outside world. Each is an interface plus one or more
  implementations selected by an environment variable.
- **`lib/`** is leaf-level: errors, crypto, cache wrapper, slugs, durations.

---

## Provider abstractions

Every external service sits behind an interface, so swapping vendors is a
configuration change and a new file — never a rewrite. All are registered in
`apps/api/src/providers/*/index.ts` and chosen by env var.

| Interface           | Env var              | Implementations               | Responsibility                                         |
| ------------------- | -------------------- | ----------------------------- | ------------------------------------------------------ |
| `VideoProvider`     | `VIDEO_PROVIDER`     | `mock`, `cloud`               | Asset metadata, rendition ladder, signed playback URLs |
| `AdProvider`        | `AD_PROVIDER`        | `mock`, `google`              | Creative selection and ad tags (per placement)         |
| `PaymentProvider`   | `PAYMENT_PROVIDER`   | `mock`, `stripe`              | Checkout sessions, webhooks, cancellation              |
| `AnalyticsProvider` | `ANALYTICS_PROVIDER` | `database`, `console`, `noop` | Event sink                                             |
| `StorageProvider`   | `STORAGE_PROVIDER`   | `local`, `s3`                 | Artwork uploads (never video)                          |
| `MailProvider`      | `MAIL_PROVIDER`      | `console`, `smtp`             | Verification and reset mail                            |

Policy lives in the **service**, never in the provider. `AdService` decides
consent, premium exemption and frequency; a provider only translates a decision
into a creative. That split is what lets `MockAdProvider` exercise the full
funnel offline.

---

## Environment variables

Every variable lives in [`.env.example`](.env.example) with a comment. The API
validates them at boot with Zod (`packages/config/src/env.ts`) and **refuses to
start** on a missing or weak secret in production, rather than degrading
silently.

| Group        | Variables                                                                                                                                                                          | Notes                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Database     | `DATABASE_URL`, `POSTGRES_*`                                                                                                                                                       | Prisma connection string                                                 |
| Cache        | `REDIS_URL`, `CACHE_TTL_SECONDS`                                                                                                                                                   | Optional at runtime: a Redis outage degrades latency, not availability   |
| API          | `API_HOST`, `API_PORT`, `PUBLIC_API_URL`, `LOG_LEVEL`, `CORS_ORIGINS`                                                                                                              | `CORS_ORIGINS` is a strict allow-list                                    |
| Auth         | `JWT_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_TTL` (15m), `JWT_REFRESH_TTL` (30d), `COOKIE_SECRET`, `COOKIE_DOMAIN`, `COOKIE_SECURE`                                             | ≥ 32 chars in production                                                 |
| Rate limits  | `RATE_LIMIT_MAX` (300), `RATE_LIMIT_WINDOW` (1 minute), `AUTH_RATE_LIMIT_MAX` (10)                                                                                                 | Redis-backed when available                                              |
| Video        | `VIDEO_PROVIDER` (`mock`\|`cloud`), `VIDEO_API_KEY`, `VIDEO_API_BASE_URL`, `VIDEO_CDN_BASE_URL`, `VIDEO_SIGNING_KEY`, `VIDEO_URL_TTL_SECONDS` (3600)                               | See [docs/VIDEO.md](docs/VIDEO.md)                                       |
| Advertising  | `AD_PROVIDER` (`mock`\|`google`), `AD_CLIENT_ID`, `AD_API_KEY`, `AD_TAG_BASE_URL`                                                                                                  | See [docs/ADVERTISING.md](docs/ADVERTISING.md)                           |
| Ad frequency | `MAX_PREROLL_PER_SESSION`, `MAX_MIDROLL_PER_HOUR`, `AD_COOLDOWN_SECONDS`, `FREE_USER_ADS_ENABLED`, `PREMIUM_USER_ADS_ENABLED`, `MIDROLL_MIN_DURATION_SECONDS`                      | Per-placement overrides in the admin panel                               |
| Analytics    | `ANALYTICS_ENABLED`, `ANALYTICS_PROVIDER`, `ANALYTICS_SALT`                                                                                                                        | The salt pseudonymises IPs and session ids                               |
| Consent      | `CONSENT_REQUIRED`, `CONSENT_VERSION`                                                                                                                                              | Bumping the version re-asks every visitor                                |
| Payments     | `PAYMENT_PROVIDER` (`mock`\|`stripe`), `PAYMENT_API_KEY`, `PAYMENT_WEBHOOK_SECRET`, `PAYMENT_PRICE_ID_MONTH`, `PAYMENT_PRICE_ID_YEAR`, `PAYMENT_SUCCESS_URL`, `PAYMENT_CANCEL_URL` |                                                                          |
| Storage      | `STORAGE_PROVIDER` (`local`\|`s3`), `STORAGE_LOCAL_DIR`, `STORAGE_PUBLIC_URL`, `S3_*`                                                                                              | Artwork only; video never passes through the API                         |
| Mail         | `MAIL_PROVIDER` (`console`\|`smtp`), `MAIL_FROM`, `SMTP_*`                                                                                                                         | `console` prints reset links to the API log                              |
| Seed         | `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_USER_PASSWORD`                                                                                                                    | Demo credentials                                                         |
| Frontend     | `NUXT_PUBLIC_*`, `WEB_URL`, `WEB_PORT`, `ADMIN_PORT`                                                                                                                               | `NUXT_PUBLIC_*` is compiled into the browser bundle — public values only |

**Secrets never reach the browser.** Provider API keys, signing keys and the
analytics salt are server-only. The only values exposed to the client are the
`NUXT_PUBLIC_*` set, and the ad client id — which is public by design.

`.env` is git-ignored. Never commit it.

---

## Database

```bash
pnpm db:migrate          # create/apply a migration (development)
pnpm db:migrate:deploy   # apply pending migrations (production/CI)
pnpm db:seed             # demo catalogue, users, ads, telemetry
pnpm db:studio           # Prisma Studio
pnpm db:reset            # drop, re-migrate, re-seed
pnpm db:generate         # regenerate the Prisma client
pnpm db:push             # push schema without a migration (prototyping only)
```

The seed is idempotent — re-running it tops up rather than duplicating — and it
finishes by invalidating the Redis cache, so a re-seed is immediately visible
instead of being masked by a stale cached response. It uses a seeded PRNG, so
the demo telemetry is identical on every machine.

Schema and index rationale: [docs/DATABASE.md](docs/DATABASE.md).

---

## Data model

18 models and 9 enums. Full field-by-field reference in
[docs/DATABASE.md](docs/DATABASE.md).

| Group        | Models                                                                 |
| ------------ | ---------------------------------------------------------------------- |
| Identity     | `User`, `RefreshToken`, `PasswordResetToken`, `EmailVerificationToken` |
| Catalogue    | `Movie`, `Genre`, `MovieGenre`, `Season`, `Episode`, `Video`           |
| Viewer state | `WatchHistory`, `Favorite`                                             |
| Monetisation | `Subscription`, `AdPlacement`, `AdEvent`                               |
| Compliance   | `ConsentRecord`, `AuditLog`, `AnalyticsEvent`                          |

| Enum                 | Values                                               |
| -------------------- | ---------------------------------------------------- |
| `Role`               | `USER`, `MODERATOR`, `ADMIN`, `SUPER_ADMIN`          |
| `MovieStatus`        | `DRAFT`, `PUBLISHED`, `ARCHIVED`                     |
| `ContentType`        | `MOVIE`, `SERIES`                                    |
| `AgeRating`          | `G`, `PG`, `PG13`, `R`, `NC17`                       |
| `VideoQuality`       | `Q360`, `Q480`, `Q720`, `Q1080`                      |
| `SubscriptionPlan`   | `FREE`, `PREMIUM`                                    |
| `SubscriptionStatus` | `ACTIVE`, `PENDING`, `CANCELED`, `EXPIRED`           |
| `AdType`             | `BANNER`, `PREROLL`, `MIDROLL`, `POSTROLL`, `NATIVE` |
| `AdEventType`        | 11 funnel events — see [Advertising](#advertising)   |

**Indexing notes.** `Movie` carries composite indexes such as
`(status, popularity DESC)` so the catalogue's default ordering is an index
scan. Search uses `pg_trgm` GIN indexes on title and original title. The
migration creates the extension `WITH SCHEMA public` and references
`public.gin_trgm_ops`, so it applies cleanly inside the test schema too.
`WatchHistory` is unique on `(userId, movieId)`, which makes progress reporting
a single upsert.

---

## API reference

Base URL `http://localhost:4000`. All responses are JSON. Full payloads, query
parameters and error codes: [docs/API.md](docs/API.md).

### Public

| Method | Path                                                         | Purpose                                                                |
| ------ | ------------------------------------------------------------ | ---------------------------------------------------------------------- |
| `GET`  | `/health`, `/health/ready`                                   | Liveness and readiness (reports Postgres and Redis; gates on Postgres) |
| `GET`  | `/home`                                                      | Hero title and curated rows                                            |
| `GET`  | `/movies`                                                    | Catalogue with filters, sort and paging                                |
| `GET`  | `/movies/:idOrSlug`                                          | Title detail (accepts either an id or a slug)                          |
| `GET`  | `/movies/:idOrSlug/related`                                  | Related titles                                                         |
| `GET`  | `/genres`                                                    | Genre list with counts                                                 |
| `GET`  | `/search`                                                    | Full-text search                                                       |
| `GET`  | `/search/autocomplete`                                       | Header autocomplete                                                    |
| `GET`  | `/recommendations`                                           | Personalised or popular fallback                                       |
| `GET`  | `/subscription/plans`                                        | Plan catalogue                                                         |
| `GET`  | `/subscription`                                              | Current subscription (authenticated)                                   |
| `GET`  | `/placeholder/poster.svg`, `/backdrop.svg`, `/subtitles.vtt` | Generated demo assets                                                  |
| `GET`  | `/consent`                                                   | Current consent record                                                 |
| `POST` | `/consent`                                                   | Record a consent decision                                              |
| `GET`  | `/ads/:placement`                                            | Request an ad slot for a placement                                     |
| `GET`  | `/ads/placements/list`                                       | Enabled placements (powers `/advertising`)                             |
| `POST` | `/ads/events`                                                | Report funnel events                                                   |
| `POST` | `/analytics/events`                                          | Report analytics events                                                |

### Authentication

| Method  | Path                        | Purpose                      |
| ------- | --------------------------- | ---------------------------- |
| `POST`  | `/auth/register`            | Create an account            |
| `POST`  | `/auth/login`               | Sign in                      |
| `POST`  | `/auth/refresh`             | Rotate the refresh token     |
| `POST`  | `/auth/logout`              | Revoke this session          |
| `POST`  | `/auth/logout-all`          | Revoke every session         |
| `GET`   | `/auth/me`                  | Current user                 |
| `PATCH` | `/auth/me`                  | Update the profile           |
| `POST`  | `/auth/change-password`     | Change password              |
| `POST`  | `/auth/forgot-password`     | Request a reset link         |
| `POST`  | `/auth/reset-password`      | Complete a reset             |
| `POST`  | `/auth/verify-email`        | Verify an address            |
| `POST`  | `/auth/resend-verification` | Resend the verification mail |

### Authenticated viewer

| Method          | Path                            | Purpose                                            |
| --------------- | ------------------------------- | -------------------------------------------------- |
| `GET`           | `/watch/:movieId`               | Playback ticket: signed URL, renditions, ad breaks |
| `POST`          | `/watch/:movieId/progress`      | Report progress                                    |
| `GET`           | `/favorites`, `/favorites/ids`  | Favourites                                         |
| `POST`/`DELETE` | `/favorites/:movieId`           | Add or remove a favourite                          |
| `GET`           | `/history`, `/history/continue` | Watch history, continue watching                   |
| `DELETE`        | `/history`                      | Clear all history                                  |
| `DELETE`        | `/history/:movieId`             | Remove one title from history                      |
| `POST`          | `/subscription/checkout`        | Start checkout                                     |
| `POST`          | `/subscription/activate`        | Activate (mock provider)                           |
| `POST`          | `/subscription/cancel`          | Cancel at period end                               |
| `POST`          | `/subscription/webhook`         | Provider webhook                                   |

### Admin (`/admin`, role-gated)

| Method                        | Path                 | Purpose                              |
| ----------------------------- | -------------------- | ------------------------------------ |
| `GET`                         | `/admin/dashboard`   | KPIs and charts                      |
| `GET`                         | `/admin/ad-stats`    | Ad funnel breakdown                  |
| `GET`                         | `/admin/audit`       | Audit log                            |
| `GET`/`POST`/`PATCH`/`DELETE` | `/admin/movies…`     | Catalogue CRUD, publish, renditions  |
| `GET`/`POST`/`PATCH`/`DELETE` | `/admin/genres…`     | Genre CRUD                           |
| `GET`/`POST`/`PATCH`          | `/admin/placements…` | Ad placements and overrides          |
| `GET`/`PATCH`                 | `/admin/users…`      | Users and roles (`SUPER_ADMIN` only) |
| `POST`                        | `/admin/uploads`     | Artwork upload                       |

### Error envelope

Every failure looks the same, which is what makes the client's error handling
one code path instead of many:

```json
{
  "statusCode": 404,
  "code": "NOT_FOUND",
  "error": "Not Found",
  "message": "Movie not found",
  "errorId": "b6f1c0d2"
}
```

`errorId` also appears in the corresponding log line, so a user-reported id
locates the exact request.

---

## Pages and routes

### Web app (`:3000`)

| Route                                                  | Purpose                         |
| ------------------------------------------------------ | ------------------------------- |
| `/`                                                    | Home: hero and curated rows     |
| `/movies`                                              | Catalogue with filters and sort |
| `/movie/[slug]`                                        | Title detail, JSON-LD, related  |
| `/watch/[id]`                                          | Player (excluded from indexing) |
| `/search`                                              | Search results                  |
| `/favorites`, `/history`                               | Viewer library                  |
| `/account`                                             | Profile, password, subscription |
| `/login`, `/register`                                  | Auth                            |
| `/forgot-password`, `/reset-password`, `/verify-email` | Account recovery                |
| `/premium`, `/premium/checkout`, `/premium/success`    | Subscription flow               |
| `/privacy`, `/terms`, `/cookie-policy`, `/advertising` | Legal and disclosure            |
| `/sitemap.xml`, `/robots.txt`                          | Crawler surfaces                |

`/advertising` is a live disclosure page: it documents every placement, the
frequency numbers pulled from the API at request time, and what advertisers do
and do not receive. It is generated, not hand-written, so it cannot drift from
the running configuration.

### Admin panel (`:3001`)

| Route                     | Purpose                             |
| ------------------------- | ----------------------------------- |
| `/`                       | Dashboard                           |
| `/movies`, `/movies/[id]` | Catalogue management and the editor |
| `/genres`                 | Genres                              |
| `/advertising`            | Placements, overrides, funnel stats |
| `/users`                  | Users and roles                     |
| `/audit`                  | Audit log                           |
| `/login`                  | Sign in                             |

---

## Authentication and sessions

| Concern          | Decision                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| Password hashing | Argon2id via `@node-rs/argon2`                                                                          |
| Access token     | JWT, 15 minutes, held **in memory only** — never in `localStorage`                                      |
| Refresh token    | Opaque random string in an `httpOnly` `SameSite=Lax` cookie                                             |
| Refresh storage  | Only a SHA-256 **hash** is stored, so a database leak yields no usable tokens                           |
| Rotation         | Every refresh issues a new token and revokes the old one                                                |
| Theft detection  | Tokens carry a `family`; reusing a revoked token revokes the whole family                               |
| CSRF             | Double-submit: a readable `sb_csrf` cookie must match the `X-CSRF-Token` header on state-changing verbs |
| Enumeration      | Registration, login and password reset return the same shape whether or not the account exists          |
| Brute force      | `AUTH_RATE_LIMIT_MAX` (default 10/min) on auth routes specifically                                      |

Access tokens live in memory, so a reload has no token — the app silently
refreshes from the cookie during bootstrap. That bootstrap is deliberately
non-blocking and runs on `app:mounted`, because awaiting it during SSR
hydration produced a hydration mismatch.

---

## Roles and permissions

| Role          | Can                                                               |
| ------------- | ----------------------------------------------------------------- |
| `USER`        | Browse, watch, favourite, keep history, subscribe                 |
| `MODERATOR`   | Everything above, plus edit catalogue metadata                    |
| `ADMIN`       | Plus publish/archive, manage genres, renditions and ad placements |
| `SUPER_ADMIN` | Plus manage users and change roles                                |

Role checks are enforced in the API, in a Fastify scope that wraps the routes it
protects — not in the UI. The admin panel hides what you cannot do as a
convenience; the API refuses it as the actual control. Every privileged mutation
writes an `AuditLog` row with the actor, action, target and a diff.

---

## Video and playback

Full detail in [docs/VIDEO.md](docs/VIDEO.md).

### The rule

**Video bytes never pass through Node.** The API is an authorisation service for
playback, not a proxy.

```
Client ──► API /watch/:id ──► signed, expiring URL ──► CDN ──► object storage
```

### The ticket

`GET /watch/:movieId` returns a playback ticket containing the signed manifest URL,
the renditions the viewer's plan allows, subtitle tracks, the resume position
and the planned ad breaks. It expires (`VIDEO_URL_TTL_SECONDS`, default one
hour), and the player re-requests it when it does.

### Signed URLs

Signatures are compatible with nginx's `secure_link` module, so the edge can
validate them with no application call:

```
?expires=<unix>&md5=<base64url(md5(expires + uri + cid + secret))>
```

The secret is last in the digest input, and the **full** URI path is signed
(including the `/vod` prefix) — both details matter, and both are covered by
unit tests. Template `VIDEO_SIGNING_KEY` into the nginx config at deploy time;
`infra/nginx/nginx.conf` carries a `__VIDEO_SIGNING_KEY__` placeholder.

### Rendition ladder

| Quality          | Plan    |
| ---------------- | ------- |
| 360p, 480p, 720p | Free    |
| 1080p            | Premium |

Enforced twice: the ticket omits renditions the plan does not allow, and the
player sets `autoLevelCapping` so ABR cannot climb past the cap even if a
manifest were permissive.

### Player behaviour

- HLS.js on most browsers; native HLS on Apple platforms.
- Manifest retries are **bounded** (`MAX_MANIFEST_RETRIES = 2`). An early
  version re-requested tickets in an endless loop on a persistent error.
- Only 401/403/410 count as an expired ticket; other failures are transient and
  retried rather than treated as an authorisation problem.

---

## Advertising

Full detail in [docs/ADVERTISING.md](docs/ADVERTISING.md).

### Placement types

| Type       | Where                        | Presentation                                              |
| ---------- | ---------------------------- | --------------------------------------------------------- |
| `BANNER`   | Home, catalogue, title pages | Labelled, reserved space so nothing shifts                |
| `PREROLL`  | Before content               | Skippable after 5s by default                             |
| `MIDROLL`  | Mid-title                    | Only on titles ≥ 45 min, spaced, never in the final 2 min |
| `POSTROLL` | After content                | Skippable                                                 |
| `NATIVE`   | Catalogue grid               | Clearly labelled "Sponsored"                              |

### Event funnel

Eleven events, recorded server-side: `AD_REQUEST`, `AD_LOADED`,
`AD_IMPRESSION`, `AD_START`, `AD_QUARTILE_25`, `AD_QUARTILE_50`,
`AD_QUARTILE_75`, `AD_COMPLETE`, `AD_SKIP`, `AD_CLICK`, `AD_ERROR`.

Impressions use an MRC-style viewability gate (50% of pixels for one continuous
second) rather than firing on render, so the numbers mean something.

### Decision order

`AdService.getSlot()` short-circuits in a fixed order and always returns the
reason:

```
unknown_placement → disabled → premium → disabled (type not allowed)
  → no_consent → frequency_capped → provider.getAd()
  → no_fill (house-ad backfill first) → ok
```

The client therefore always knows _why_ a slot is blank, which turns "ads
aren't showing" from a guess into a lookup.

### Frequency policy

Defaults in `packages/config/src/ads.ts`, overridable per environment and then
per placement; the stricter value wins.

| Setting                        | Default |
| ------------------------------ | ------- |
| `MAX_PREROLL_PER_SESSION`      | 1       |
| `MAX_MIDROLL_PER_HOUR`         | 2       |
| `AD_COOLDOWN_SECONDS`          | 600     |
| `MIDROLL_MIN_DURATION_SECONDS` | 2700    |
| `SKIP_AFTER_SECONDS`           | 5       |

Counters live in Redis, keyed by a salted session hash. Two deliberate
asymmetries:

- **Video ads fail closed.** If the counter is unreachable the count is
  _unknown_, and no video ad is served — a cache outage must not flood viewers.
- **Banners fail open.** They are non-intrusive, so an unknown counter still
  serves.

A creative that never loads cannot hold playback hostage: an 8-second watchdog
reports `AD_ERROR: load_timeout` and releases the break.

### What advertisers get

Placement, page type and coarse context. No email, no name, no precise
location, no cross-site identifier. Ad requests carry a rotating pseudonymous
session id, not a user id.

---

## Consent and privacy

Full detail in [docs/PRIVACY.md](docs/PRIVACY.md).

Three categories: **Essential** (always on, cannot be switched off),
**Analytics**, **Advertising**. The banner appears on first visit when
`CONSENT_REQUIRED=true`; the decision is stored in a first-party cookie for 180
days and mirrored to `ConsentRecord` for a durable audit trail. Bumping
`CONSENT_VERSION` re-asks everyone. Preferences are reachable from the footer on
every page.

**Nothing advertising-related loads before consent.** No ad SDK, no ad request,
no ad cookie. Analytics is gated the same way. This is enforced in the API too:
`AdService` refuses a slot with `no_consent`, so a client bug cannot leak past
the gate. The e2e suite asserts both directions — no ad request while consent is
withheld, and an ad request once it is granted.

**A note on the consent cookie.** The store reads and writes `document.cookie`
directly rather than using `useCookie`. `useCookie` is backed by `useState`,
which hydrates from the SSR payload — and because pages are edge-cached, that
payload can come from a render made for a visitor who had no cookie, at which
point Nuxt flushes `null` back and _deletes a real visitor's consent_. Owning
the cookie removes that class of bug. The banner is client-only for the same
reason.

Data minimisation: registration asks for email, password and a display name.
IP addresses and session ids are stored **pseudonymised** with
`ANALYTICS_SALT`, never raw.

---

## Premium subscriptions

|                        | Free        | Premium                                  |
| ---------------------- | ----------- | ---------------------------------------- |
| Price                  | 0           | $7.99/month, or yearly at ~2 months free |
| Max quality            | 720p        | 1080p                                    |
| Advertising            | Yes, capped | None                                     |
| Catalogue              | Full        | Full                                     |
| History and favourites | Yes         | Yes                                      |

`SubscriptionService` owns entitlement; the provider owns money. That split is
why `MockPaymentProvider` can drive the entire flow — checkout redirects to
`/premium/checkout` inside the app, activation flips the entitlement, and the
ad layer stops serving immediately, with no payment network involved. Switching
to Stripe is `PAYMENT_PROVIDER=stripe` plus price ids and a webhook secret.

Cancellation is at period end, so entitlement survives until the paid term
expires. `scripts/maintenance.mjs` expires lapsed subscriptions and prunes dead
refresh tokens.

---

## Search and recommendations

**Search** uses PostgreSQL trigram (`pg_trgm`) GIN indexes, so it tolerates
typos and partial words without a separate search service. The header
autocomplete is debounced client-side and cached server-side for 60 seconds.

**Recommendations** are a transparent, explainable score rather than a black
box:

```
score = genreMatch·0.4 + popularity·0.3 + rating·0.2 + recentActivity·0.1
```

`genreMatch` comes from the viewer's watch history and favourites; `popularity`
is a time-decayed score kept on `Movie`. A signed-out visitor gets the popular
fallback, so the row is never empty.

---

## Caching

| Key                     | TTL   |
| ----------------------- | ----- |
| `cache:movies:list`     | 120s  |
| `cache:movies:detail`   | 300s  |
| `cache:movies:related`  | 600s  |
| `cache:movies:trending` | 300s  |
| `cache:genres`          | 3600s |
| `cache:search`          | 60s   |
| `cache:admin:dashboard` | 60s   |

The cache wrapper **fails open**: if Redis is unavailable the request falls
through to Postgres. An outage costs latency, not availability.

Two hard-won rules:

- **Cache DTOs, not rows.** Caching a Prisma row and reading it back produced
  `createdAt.toISOString is not a function`, because JSON round-tripping turns
  a `Date` into a string. Services now serialise before caching.
- **Invalidate on write.** Admin mutations and `db:seed` both clear the
  affected prefixes, so a change is visible immediately.

Nuxt adds a second layer: catalogue pages use `routeRules` with `swr`, so the
edge serves a cached render while revalidating. Anything per-visitor is wrapped
in `<ClientOnly>` so it never enters a shared payload.

---

## Analytics

First-party, no third-party tracker. Eleven event types:

`page_view`, `movie_view`, `watch_start`, `watch_progress`, `watch_complete`,
`favorite_add`, `favorite_remove`, `search`, `ad_impression`, `ad_click`,
`subscription_start`.

Events go through `AnalyticsProvider`, so the sink is swappable: `database`
(default, feeds the admin dashboard), `console` (development), `noop`
(disabled). Collection is gated on analytics consent, and identifiers are
salted before storage.

---

## SEO

- Server-rendered catalogue and title pages with per-page `title`,
  `description`, canonical URL and OpenGraph/Twitter tags.
- JSON-LD `Movie` / `TVSeries` structured data on every title page. `<` is
  escaped before embedding, so a title containing a closing script tag cannot
  break out of the element.
- Generated `sitemap.xml` covering the catalogue and legal pages, and a
  `robots.txt` that points at it while excluding `/account`, `/favorites`,
  `/history` and `/watch/*`.
- The player page is explicitly `noindex` — it is a viewer surface, not a
  landing page.

---

## Admin panel

An SPA on `:3001`, deliberately not server-rendered: it is behind a login, so
SSR would buy nothing.

- **Dashboard** — users, subscriptions, watch time, ad funnel, top titles,
  charts over the last two weeks.
- **Catalogue** — create, edit, publish, archive; manage genres, seasons,
  episodes and renditions; upload artwork through `StorageProvider`.
- **Advertising** — placements, per-placement frequency overrides, enable/
  disable, and the funnel breakdown per placement.
- **Users** — search, inspect, change roles (`SUPER_ADMIN` only).
- **Audit** — who changed what, when, with a diff.

---

## Mobile and UI

Dark, cinematic and mobile-first. Verified on an iPhone-class viewport and
Android Chrome, and covered by a dedicated Playwright `mobile` project.

- Fluid type and spacing; no fixed-width layouts.
- `env(safe-area-inset-*)` respected, so nothing hides behind a notch or a home
  indicator.
- A bottom navigation bar on small screens, with `touch-manipulation` and
  suppressed tap highlights on controls.
- Controls carry generous padding rather than icon-sized hit areas, so they
  stay comfortable to tap on a phone.
- Reserved space for every image and ad slot, so the page does not shift as
  things load.
- `prefers-reduced-motion` honoured.
- Keyboard-reachable player controls with visible focus rings, and `aria-label`
  on icon-only buttons.

---

## Security

Full notes in [docs/SECURITY.md](docs/SECURITY.md).

- Argon2id password hashing; **no plaintext password anywhere**, including logs.
- Refresh tokens stored as hashes, rotated on use, with family-based theft
  detection.
- Access tokens in memory only.
- Zod validation at **every** route boundary — nothing reaches a service
  unvalidated.
- Parameterised queries throughout (Prisma); no string-built SQL.
- Helmet security headers and a strict CORS allow-list.
- Rate limiting globally and, more tightly, on auth routes.
- CSRF double-submit on state-changing verbs.
- RBAC enforced server-side, with an audit trail on privileged mutations.
- Provider secrets and signing keys are server-only.
- No user-controlled HTML is ever rendered as markup.
- The API refuses to boot in production with example or weak secrets.

---

## Observability

Every request logs one structured line:

```json
{
  "level": "info",
  "requestId": "3f9c1a7e",
  "userId": "clx…",
  "method": "GET",
  "path": "/movies/neon-harbour",
  "statusCode": 200,
  "duration": 12
}
```

Errors add an `errorId` that is also returned to the client, so a
user-reported id points straight at the failing request. `LOG_LEVEL` is
configurable; `/health/ready` checks Postgres so an orchestrator can tell
"process alive" from "actually able to serve".

---

## Development

```bash
pnpm typecheck   # tsc + vue-tsc across every workspace
pnpm lint        # ESLint (flat config)
pnpm lint:fix    # ESLint with --fix
pnpm format      # Prettier
pnpm test        # unit + integration tests
pnpm test:e2e    # Playwright, against a running stack
pnpm build       # build every app
pnpm clean       # remove build output and caches
```

**Useful details**

- The API hot-reloads with `tsx watch`; the Nuxt apps use Vite HMR.
- Password reset and verification links are printed to the API log when
  `MAIL_PROVIDER=console`.
- `MockPaymentProvider` sends checkout to `/premium/checkout` inside the app, so
  the whole subscribe → activate → entitlement flow works with no payment
  network.
- Artwork is generated on demand as SVG by `GET /placeholder/poster.svg`, so the
  demo needs no image assets.
- ESLint parses `.vue` files with `vue-eslint-parser` wrapping the TypeScript
  parser; without that nesting, every SFC script block reports as a parse error.

---

## Script reference

| Script                                       | Does                                                          |
| -------------------------------------------- | ------------------------------------------------------------- |
| `pnpm dev`                                   | All three apps in parallel                                    |
| `pnpm dev:api` / `dev:web` / `dev:admin`     | One app                                                       |
| `pnpm build`                                 | Build every app (`--if-present`: packages have no build step) |
| `pnpm start`                                 | Run the built apps                                            |
| `pnpm typecheck`                             | `tsc` + `vue-tsc` across every workspace                      |
| `pnpm lint` / `lint:fix`                     | ESLint                                                        |
| `pnpm format`                                | Prettier                                                      |
| `pnpm test`                                  | Every unit and integration suite                              |
| `pnpm test:e2e`                              | Playwright                                                    |
| `pnpm db:migrate` / `db:migrate:deploy`      | Migrations (dev / production)                                 |
| `pnpm db:seed` / `db:reset` / `db:studio`    | Demo data, full reset, Prisma Studio                          |
| `pnpm db:generate` / `db:push`               | Prisma client, schema push                                    |
| `pnpm docker:up` / `down` / `logs` / `build` | Compose shortcuts                                             |
| `pnpm clean`                                 | Remove build output, caches and `node_modules`                |

---

## Testing

| Suite                   | Command                                    | Needs              | Count           |
| ----------------------- | ------------------------------------------ | ------------------ | --------------- |
| API unit + integration  | `pnpm --filter @streambox/api test`        | Postgres + Redis   | 173             |
| `@streambox/validation` | `pnpm --filter @streambox/validation test` | —                  | 42              |
| `@streambox/ui`         | `pnpm --filter @streambox/ui test`         | —                  | 20              |
| Web unit                | `pnpm --filter @streambox/web test`        | —                  | 9               |
| End-to-end              | `pnpm test:e2e`                            | Full stack, seeded | 66 (+4 skipped) |

All green as of the last full run. The 4 skipped are `mobile.spec.ts` correctly
skipping itself on the desktop project.

Integration tests run against a dedicated `streambox_test` **schema** in the
same database (no extra privileges needed) and Redis database 15, both wiped
between cases. They exercise the real HTTP stack through `app.inject()` — real
plugins, real middleware, real queries — rather than calling services directly.

The e2e suite drives a real browser over the real stack, in two projects
(`desktop` and `mobile`), covering: consent gating in both directions, auth and
favourites persistence, catalogue filtering and sorting, search, the 404 page,
the player and ad funnel for free and premium viewers, the quality cap, the full
premium purchase flow, SEO surfaces and the mobile layout.

```bash
# Point Playwright at a Chromium it did not download itself:
PLAYWRIGHT_CHROMIUM_PATH=/path/to/chrome pnpm test:e2e

# Reuse servers you already started. Start the API with raised limits in that
# case — one browser driving the whole suite from a single IP legitimately
# exceeds the production rate limits, and throttled requests look like
# application failures. (Playwright's own `webServer` does this for you.)
RATE_LIMIT_MAX=100000 AUTH_RATE_LIMIT_MAX=100000 pnpm dev:api
E2E_NO_SERVER=1 pnpm test:e2e
```

`E2E_NO_SERVER=1` requires servers to already be listening — Playwright will not
start them for you, and every test fails immediately if nothing is on the port.

---

## Docker

```bash
cp .env.example .env      # set real secrets first
docker compose up -d --build
```

Services: `postgres`, `redis`, `api`, `web`, `admin`, `nginx`. Everything is
reachable through Nginx on **http://localhost:8080** —
`/` (site), `/admin/` (panel), `/api/` (API), `/vod/` (video origin).

All images are multi-stage builds and run as a non-root user. Postgres and Redis
have healthchecks, and the app services wait on them. Migrations run from the
API entrypoint on start (`RUN_MIGRATIONS=true`). To load the demo catalogue
once: `RUN_SEED=true docker compose up -d api`.

`docker-compose.dev.yml` is the lightweight variant — Postgres and Redis only —
for when you want the apps running natively with hot reload.

Scale a stateless service horizontally:

```bash
docker compose up -d --scale api=3 --scale web=2
```

---

## Production deployment

Full walk-through in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). The short version:

1. Generate fresh secrets; the API refuses example values in production.
2. Point `VIDEO_PROVIDER` at your real video platform and set
   `VIDEO_CDN_BASE_URL`; template `VIDEO_SIGNING_KEY` into the Nginx config so
   the edge can validate signed URLs.
3. Set `AD_PROVIDER`, the ad unit paths on each placement, and confirm the
   frequency policy.
4. Set `PAYMENT_PROVIDER=stripe` with its price ids and webhook secret.
5. Set `COOKIE_SECURE=true`, a real `COOKIE_DOMAIN` and the exact
   `CORS_ORIGINS`.
6. Terminate TLS at the load balancer or add certificates to Nginx.
7. Run `pnpm db:migrate:deploy` as a release step, or leave it to the
   entrypoint.
8. Schedule `scripts/maintenance.mjs` (token pruning, subscription expiry).

**Scaling.** `api`, `web` and `admin` are stateless and scale horizontally;
session state lives in Postgres and Redis, not in process memory. Postgres is
the one component that needs a real plan — read replicas for the catalogue, and
the indexes described in [docs/DATABASE.md](docs/DATABASE.md).

---

## Demo accounts

Created by `pnpm db:seed` (passwords come from `SEED_ADMIN_PASSWORD` /
`SEED_USER_PASSWORD`):

| Email                       | Role / plan    | Password      |
| --------------------------- | -------------- | ------------- |
| `admin@streambox.local`     | SUPER_ADMIN    | `Admin12345!` |
| `manager@streambox.local`   | ADMIN          | `Admin12345!` |
| `moderator@streambox.local` | MODERATOR      | `Admin12345!` |
| `viewer1@streambox.local`   | USER — Premium | `User12345!`  |
| `viewer6@streambox.local`   | USER — Free    | `User12345!`  |

There are seven viewer accounts, `viewer1`–`viewer7`. `viewer1`–`viewer3` have
active Premium subscriptions (one set to cancel at period end); `viewer4` and
`viewer5` have lapsed ones, which is what you want when testing how expiry
behaves; `viewer6` and `viewer7` are on the free, ad-supported plan.

Sign in as `viewer6` to see advertising, and as `viewer1` to confirm it is
absent and 1080p is available.

---

## Troubleshooting

| Symptom                                            | Cause and fix                                                                                                                                                     |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API exits at boot with a config error              | A secret is missing or too short. The validator names the variable — it fails fast on purpose.                                                                    |
| Everything 429s during a local test run            | The API's own rate limiter. Start it with `RATE_LIMIT_MAX=100000 AUTH_RATE_LIMIT_MAX=100000` for e2e work.                                                        |
| Every e2e test fails instantly                     | `E2E_NO_SERVER=1` with nothing listening. Drop the flag and let Playwright manage the servers.                                                                    |
| Stale data after `db:seed`                         | A previous run's cache. The seed now invalidates Redis itself; if you are mid-debug, flush the cache prefixes.                                                    |
| A dev server ignores changed env vars              | An orphaned `tsx watch` still holds the port. Find it with `fuser -n tcp 4000` and kill the process group — matching on the command name can kill your own shell. |
| `vue-tsc` reports nonsense syntax errors in an SFC | A literal closing `script` tag inside a comment in the script block terminates the block early. Reword the comment.                                               |
| `pnpm build` fails on a package                    | Packages are consumed as source and have no build script; the root script uses `--if-present`.                                                                    |
| Video 403s from the edge                           | The nginx `secure_link` secret does not match `VIDEO_SIGNING_KEY`, or the signed path is missing its `/vod` prefix.                                               |
| Migration fails on `pg_trgm`                       | The extension must be created `WITH SCHEMA public` and referenced as `public.gin_trgm_ops` so it resolves inside the test schema.                                 |

---

## Documentation

> The documents in `docs/` are written in Russian, the project's primary
> documentation language.

| Document                                | Contents                                                        |
| --------------------------------------- | --------------------------------------------------------------- |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Services, request flow, provider abstractions, caching, scaling |
| [API.md](docs/API.md)                   | Every endpoint, payloads, error codes                           |
| [DATABASE.md](docs/DATABASE.md)         | Models, relationships, indexes, migrations                      |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md)     | Docker, Nginx, scaling, backups, operations                     |
| [ADVERTISING.md](docs/ADVERTISING.md)   | Placements, providers, frequency policy, event funnel           |
| [VIDEO.md](docs/VIDEO.md)               | Playback pipeline, providers, signed URLs, transcoding ladder   |
| [SECURITY.md](docs/SECURITY.md)         | Auth model, RBAC, hardening, threat notes                       |
| [PRIVACY.md](docs/PRIVACY.md)           | What is stored, consent model, retention                        |

## Licence

MIT for the application code. Content is the operator's responsibility.
