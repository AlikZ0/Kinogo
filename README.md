# StreamBox

A production-shaped streaming platform: catalogue, search, HLS playback with an
advertising layer, accounts, favourites, watch history, recommendations, a
Premium subscription, an admin panel and first-party analytics.

> **Content licensing.** StreamBox streams only what the operator owns or is
> licensed to distribute. It contains no scraping, no DRM circumvention and no
> mechanism for acquiring third-party copies. Assets are referenced through the
> `VideoProvider` interface, and every title carries a licence/attribution note
> that is shown on its public page. The demo catalogue is *fictional placeholder
> metadata* plus a handful of openly licensed sample streams — see
> [docs/VIDEO.md](docs/VIDEO.md) before pointing it at real content.

| Surface | Dev URL | Stack |
| --- | --- | --- |
| Web app | http://localhost:3000 | Nuxt 3, Vue 3, TypeScript, Pinia, Tailwind, HLS.js |
| API | http://localhost:4000 | Fastify 5, TypeScript, Prisma, PostgreSQL, Redis |
| Admin | http://localhost:3001 | Nuxt 3 (SPA) |

---

## Contents

- [Quick start](#quick-start)
- [Repository layout](#repository-layout)
- [Environment variables](#environment-variables)
- [Database](#database)
- [Development](#development)
- [Testing](#testing)
- [Docker](#docker)
- [Production deployment](#production-deployment)
- [Demo accounts](#demo-accounts)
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

---

## Environment variables

Every variable lives in [`.env.example`](.env.example) with a comment. The API
validates them at boot with Zod (`packages/config/src/env.ts`) and **refuses to
start** on a missing or weak secret in production, rather than degrading
silently.

| Group | Variables | Notes |
| --- | --- | --- |
| Database | `DATABASE_URL`, `POSTGRES_*` | Prisma connection string |
| Cache | `REDIS_URL`, `CACHE_TTL_SECONDS` | Optional at runtime: a Redis outage degrades latency, not availability |
| API | `API_HOST`, `API_PORT`, `PUBLIC_API_URL`, `LOG_LEVEL`, `CORS_ORIGINS` | `CORS_ORIGINS` is a strict allow-list |
| Auth | `JWT_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL`, `COOKIE_SECRET`, `COOKIE_DOMAIN`, `COOKIE_SECURE` | ≥ 32 chars in production |
| Rate limits | `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW`, `AUTH_RATE_LIMIT_MAX` | Redis-backed when available |
| Video | `VIDEO_PROVIDER` (`mock`\|`cloud`), `VIDEO_API_KEY`, `VIDEO_API_BASE_URL`, `VIDEO_CDN_BASE_URL`, `VIDEO_SIGNING_KEY`, `VIDEO_URL_TTL_SECONDS` | See [docs/VIDEO.md](docs/VIDEO.md) |
| Advertising | `AD_PROVIDER` (`mock`\|`google`), `AD_CLIENT_ID`, `AD_API_KEY`, `AD_TAG_BASE_URL` | See [docs/ADVERTISING.md](docs/ADVERTISING.md) |
| Ad frequency | `MAX_PREROLL_PER_SESSION`, `MAX_MIDROLL_PER_HOUR`, `AD_COOLDOWN_SECONDS`, `FREE_USER_ADS_ENABLED`, `PREMIUM_USER_ADS_ENABLED`, `MIDROLL_MIN_DURATION_SECONDS` | Per-placement overrides in the admin panel |
| Analytics | `ANALYTICS_ENABLED`, `ANALYTICS_PROVIDER`, `ANALYTICS_SALT` | The salt pseudonymises IPs and session ids |
| Consent | `CONSENT_REQUIRED`, `CONSENT_VERSION` | Bumping the version re-asks every visitor |
| Payments | `PAYMENT_PROVIDER` (`mock`\|`stripe`), `PAYMENT_API_KEY`, `PAYMENT_WEBHOOK_SECRET`, `PAYMENT_PRICE_ID_MONTH`, `PAYMENT_PRICE_ID_YEAR`, `PAYMENT_SUCCESS_URL`, `PAYMENT_CANCEL_URL` | |
| Storage | `STORAGE_PROVIDER` (`local`\|`s3`), `STORAGE_LOCAL_DIR`, `STORAGE_PUBLIC_URL`, `S3_*` | Artwork only; video never passes through the API |
| Mail | `MAIL_PROVIDER` (`console`\|`smtp`), `MAIL_FROM`, `SMTP_*` | `console` prints reset links to the API log |
| Frontend | `NUXT_PUBLIC_*`, `WEB_URL`, `WEB_PORT`, `ADMIN_PORT` | `NUXT_PUBLIC_*` is compiled into the browser bundle — public values only |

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
```

The seed is idempotent — re-running it tops up rather than duplicating. Schema
and index rationale: [docs/DATABASE.md](docs/DATABASE.md).

---

## Development

```bash
pnpm typecheck   # tsc + vue-tsc across every workspace
pnpm lint        # ESLint (flat config)
pnpm format      # Prettier
pnpm test        # unit + integration tests
pnpm test:e2e    # Playwright, against a running stack
pnpm build       # build every app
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

---

## Testing

| Suite | Command | Needs |
| --- | --- | --- |
| API unit | `pnpm --filter @streambox/api test` | — |
| API integration | same command | Postgres + Redis |
| Shared packages | `pnpm --filter @streambox/validation test` | — |
| End-to-end | `pnpm test:e2e` | Full stack, seeded |

Integration tests run against a dedicated `streambox_test` **schema** in the
same database (no extra privileges needed) and Redis database 15, both wiped
between cases. The e2e suite drives a real browser over the real stack.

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

---

## Docker

```bash
cp .env.example .env      # set real secrets first
docker compose up -d --build
```

Services: `postgres`, `redis`, `api`, `web`, `admin`, `nginx`. Everything is
reachable through Nginx on **http://localhost:8080** —
`/` (site), `/admin/` (panel), `/api/` (API), `/vod/` (video origin).

Migrations run from the API entrypoint on start (`RUN_MIGRATIONS=true`). To load
the demo catalogue once: `RUN_SEED=true docker compose up -d api`.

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

---

## Demo accounts

Created by `pnpm db:seed` (passwords come from `SEED_ADMIN_PASSWORD` /
`SEED_USER_PASSWORD`):

| Email | Role / plan | Password |
| --- | --- | --- |
| `admin@streambox.local` | SUPER_ADMIN | `Admin12345!` |
| `manager@streambox.local` | ADMIN | `Admin12345!` |
| `moderator@streambox.local` | MODERATOR | `Admin12345!` |
| `viewer1@streambox.local` | USER — Premium | `User12345!` |
| `viewer6@streambox.local` | USER — Free | `User12345!` |

`viewer1`–`viewer3` have active Premium subscriptions; `viewer4`–`viewer7` are
on the free, ad-supported plan.

---

## Documentation

| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Services, request flow, provider abstractions, caching, scaling |
| [API.md](docs/API.md) | Every endpoint, payloads, error codes |
| [DATABASE.md](docs/DATABASE.md) | Models, relationships, indexes, migrations |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Docker, Nginx, scaling, backups, operations |
| [ADVERTISING.md](docs/ADVERTISING.md) | Placements, providers, frequency policy, event funnel |
| [VIDEO.md](docs/VIDEO.md) | Playback pipeline, providers, signed URLs, transcoding ladder |
| [SECURITY.md](docs/SECURITY.md) | Auth model, RBAC, hardening, threat notes |
| [PRIVACY.md](docs/PRIVACY.md) | What is stored, consent model, retention |

## Licence

MIT for the application code. Content is the operator's responsibility.
