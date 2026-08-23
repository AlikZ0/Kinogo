# Architecture

## Goals that shaped the design

1. **Every external service is replaceable.** Video platform, ad network,
   payment gateway, object storage, mail and analytics sink each sit behind an
   interface, and the domain code depends only on that interface.
2. **The API is stateless.** Sessions live in Postgres, cache and counters in
   Redis. Any instance can serve any request, so horizontal scaling is a
   replica-count change.
3. **Large media never touches Node.** The API mints short-lived signed URLs;
   bytes flow from a CDN or the Nginx video origin straight to the player.
4. **Entitlement and ad policy are decided server-side.** A tampered client
   cannot unlock 1080p or skip a frequency cap, because the decision never
   happens in the browser.
5. **Privacy is a property of the data model,** not of a policy document: IPs
   and session ids are stored only as salted hashes.

## Services

```
                        ┌──────────────────────────────┐
   Browser ───────────► │  Nginx (edge)                │
                        │  routing · cache · signed URL │
                        └──┬───────────┬───────────┬───┘
                           │           │           │
                  ┌────────▼───┐ ┌─────▼──────┐ ┌──▼────────────┐
                  │ web (Nuxt) │ │ admin(Nuxt)│ │ api (Fastify) │
                  │ SSR        │ │ SPA        │ │ REST          │
                  └────────┬───┘ └─────┬──────┘ └──┬────────┬───┘
                           └───────────┴───────────┘        │
                                                   ┌────────▼────────┐
                                                   │ PostgreSQL      │
                                                   │ Redis           │
                                                   └─────────────────┘
                           ┌──────────────────────────────────────────┐
   Player ◄─── signed URL ─┤ CDN / video origin (HLS manifests+segs)  │
                           └──────────────────────────────────────────┘
```

Each box is a separate container and scales on its own axis:

| Service | Scaling driver | Notes |
| --- | --- | --- |
| `web` | Page views | Stateless; SSR cached at the edge via `routeRules` |
| `admin` | Staff count | Tiny; can be network-restricted |
| `api` | Requests/sec | Stateless; add replicas freely |
| `postgres` | Catalogue + telemetry volume | Read replicas for reporting |
| `redis` | Cache + counter traffic | Failure degrades latency only |
| Video delivery | Concurrent streams | Entirely outside the app process |
| Workers | Batch jobs | `scripts/maintenance.mjs`, run from cron |

## API layering

```
route (modules/*)      HTTP shape: parse with Zod, call a service, serialise
      │                Never contains business rules.
      ▼
service (services/*)   Business rules. Framework-free — takes Prisma, cache,
      │                providers and returns DTOs.
      ▼
provider (providers/*) Talks to one external system. Knows nothing about
                       StreamBox rules.
```

The container in `src/context.ts` builds the graph once per process and hands it
to routes as `app.ctx`. Tests build the same container with an injected Prisma
client, which is why the integration suite exercises the real application rather
than a mock of it.

### Request pipeline

```
onRequest   logging      → assign/propagate requestId
            security     → helmet, CORS, cookies, rate limit, CSRF check
            identity     → salted session/client hashes, consent state
preHandler  auth         → optional or required JWT, RBAC guard
handler     route        → Zod parse → service → DTO
onResponse  logging      → requestId, userId, method, path, status, duration
onError     errors       → single envelope { error: { code, message, errorId } }
```

## Provider abstractions

| Interface | Implementations | Selected by |
| --- | --- | --- |
| `VideoProvider` | `MockVideoProvider`, `CloudVideoProvider` | `VIDEO_PROVIDER` |
| `AdProvider` | `MockAdProvider` (house ads), `GoogleAdsProvider` | `AD_PROVIDER` + per-placement `provider` |
| `PaymentProvider` | `MockPaymentProvider`, `StripePaymentProvider` | `PAYMENT_PROVIDER` |
| `AnalyticsProvider` | `DatabaseAnalyticsProvider`, `ConsoleAnalyticsProvider`, `NoopAnalyticsProvider` | `ANALYTICS_PROVIDER` |
| `StorageProvider` | `LocalStorageProvider`, `S3StorageProvider` | `STORAGE_PROVIDER` |
| `MailProvider` | `ConsoleMailProvider`, `SmtpMailProvider` | `MAIL_PROVIDER` |

Adding a provider is three steps: implement the interface, register it in that
provider's `index.ts`, extend the env enum. No service changes.

The ad registry is a `Map<string, AdProvider>` rather than a single instance,
because each placement names its own provider — so one site can run Google on
display slots and a different network on video, and fall back to first-party
house ads on a no-fill.

## Playback path

```
1. Player  GET /watch/:movieId
2. API     resolve title → active renditions (episode-scoped for series)
3. API     entitlement: plan → max rendition (FREE ≤ 720p, PREMIUM ≤ 1080p)
4. API     VideoProvider.getPlaybackUrl() → short-lived signed URL
5. API     AdService.planBreaks() → pre/mid/post-roll schedule
6. Player  HLS.js (or native HLS on Apple) plays the manifest;
           autoLevelCapping enforces the plan ceiling inside ABR
7. Player  progress heartbeat every 15s → POST /watch/:id/progress
```

The signed URL is minted per request and expires (`VIDEO_URL_TTL_SECONDS`).
Playback pages are never SSR-cached, so a signed URL cannot leak into a cached
HTML document.

## Caching

| Layer | What | Invalidation |
| --- | --- | --- |
| Nginx | Generated artwork, uploaded images, `_nuxt` assets | Immutable URLs |
| Nuxt `routeRules` | Home, catalogue, movie pages (SWR) | TTL |
| Redis | Movie DTOs, lists, genres, search, dashboard, placements | Explicit on write |
| Prisma | — | — |

Two rules learned the hard way and enforced in code:

- **Cache DTOs, not Prisma rows.** A row round-trips through JSON, which turns
  `Date` into `string`; a later `.toISOString()` then throws on a cache *hit*
  only. `MovieService` caches the finished DTO.
- **Never cache a per-visitor decision into shared HTML.** The consent banner is
  rendered client-only and re-reads the cookie on the client, because the page
  around it is edge-cached and may have been rendered for someone else.

Redis is always optional: `Cache` swallows transport errors and reports a miss,
and the rate limiter falls back to per-instance counters.

## Frontend structure

`apps/web` is SSR-first for crawlable catalogue pages and a fast first paint.
Personal surfaces (`/watch`, `/account`, `/history`, `/favorites`, `/premium/*`)
are client-rendered — they are personal by nature, and keeping them out of the
cache removes a whole class of leak.

State: Pinia for the session and consent; `useAsyncData` for server data. The
access token lives in memory only; the refresh token is an httpOnly cookie
rotated on every use, so an XSS bug cannot steal a long-lived credential.

`apps/admin` is a pure SPA: every screen is authenticated, so SSR would add
nothing but risk.

## Recommendations

`RecommendationService.forUser` scores a bounded candidate pool:

```
score = genreMatch·0.4 + popularity·0.3 + rating·0.2 + recentActivity·0.1
```

Each term is normalised to 0..1 first, so the weights behave as written and can
be re-tuned from configuration. Genre affinity is built from watch history
(completed titles weigh 1.5×) and favourites (2×). Replacing this with an ML
ranker means reimplementing one method — the route, the DTO and the UI stay.

## Failure behaviour

| Dependency down | Result |
| --- | --- |
| Redis | Slower reads; ad video frequency capping fails *closed*, banners fail open |
| Ad provider | House ads backfill; `AD_ERROR` recorded |
| Video provider | Playback returns a typed error; the player offers a retry |
| Payment provider | Checkout errors; existing entitlements unaffected |
| Mail provider | Registration still succeeds; verification can be re-sent |
| Postgres | Readiness probe fails and the instance is pulled from rotation |
