# Database

PostgreSQL 16 with Prisma. Schema: `apps/api/prisma/schema.prisma`.

## Model map

```
User ──┬── RefreshToken            rotating sessions (hashes only)
       ├── PasswordResetToken
       ├── EmailVerificationToken
       ├── Subscription            plan lifecycle
       ├── WatchHistory ──► Movie  resume position, completion
       ├── Favorite     ──► Movie
       ├── AdEvent      ──► AdPlacement, Movie
       ├── AnalyticsEvent
       ├── ConsentRecord
       └── AuditLog (as actor)

Movie ─┬── MovieGenre ──► Genre    many-to-many
       ├── Video                   one row per rendition
       └── Season ──► Episode ──► Video
```

## Tables

### `User`

| Column | Type | Notes |
| --- | --- | --- |
| `email` | unique | Normalised to lower case before storage |
| `passwordHash` | text | Argon2id. Never reversible |
| `role` | enum | `USER` \| `MODERATOR` \| `ADMIN` \| `SUPER_ADMIN` |
| `plan` | enum | **Denormalised** current plan, kept in sync by `SubscriptionService` so the playback path needs no join |
| `emailVerified`, `isActive` | bool | `isActive=false` blocks login and kills sessions |
| `termsAcceptedAt` | timestamp | Compliance evidence from registration |
| `lastLoginAt` | timestamp | |

Indexes: `role`, `plan`, `createdAt`.

### `RefreshToken`

Only `sha256(token)` is stored, so a database leak cannot be replayed. `family`
groups every token descended from one login: replaying a rotated token revokes
the whole family, which is the standard token-theft signal. `userAgentHash` and
`ipHash` are salted hashes, never the raw values.

Indexes: `userId`, `family`, `expiresAt`.

### `Movie`

`slug` is the public identifier and is **never** rewritten by a title edit —
existing links and search rankings must survive an editorial rename.

| Column | Notes |
| --- | --- |
| `duration` | Minutes |
| `status` | `DRAFT` \| `PUBLISHED` \| `ARCHIVED`; only `PUBLISHED` is public |
| `popularity` | Decayed running score (`popularity·0.995 + 1` per view) so "Trending" does not calcify |
| `viewCount` | Lifetime counter |
| `licenseNote` | Licence/attribution text shown on the public page |
| `publishedAt` | Drives the "New releases" ordering |

Composite indexes match the actual sorts:

```
(status, popularity DESC)    "popular"
(status, publishedAt DESC)   "newest"
(status, rating DESC)        "top rated"
(status, title)              alphabetical
year · type · language · ageRating   filters
```

### `Video`

One row per rendition. `provider` + `externalId` point at an asset inside a
video platform; `hlsUrl`/`playbackUrl` may be absolute (an external stream) or a
path the `VideoProvider` signs. `requiredPlan` is what makes 1080p Premium-only.
`episodeId` scopes a rendition to one episode of a series; `NULL` means the
rendition belongs to the title itself.

`subtitles` is JSON: `[{ language, label, url, default }]`.

Indexes: `(movieId, isActive)`, `episodeId`, `provider`.

### `WatchHistory`

Unique on `(userId, movieId)` — one resume point per title, updated in place, so
history cannot grow without bound from a single film. `durationSeconds` is
captured from the player so completion percentage does not depend on metadata
being correct.

Indexes: `(userId, updatedAt DESC)` plus a partial index on unfinished rows,
which is exactly the "continue watching" query.

### `Subscription`

Holds the provider's opaque ids (`providerCustomerId`,
`providerSubscriptionId`) so a PSP can be swapped without touching the domain
model. `cancelAtPeriodEnd` keeps access until `expiresAt`. Expiry is applied
lazily on read *and* by a batch pass (`expireDue()`), so a missed cron does not
grant free Premium.

### `AdPlacement` / `AdEvent`

`AdPlacement.config` is JSON and carries both provider settings
(`adUnitPath`, `slotId`, `clientId`, sizes) and optional overrides of the global
frequency policy (`MAX_MIDROLL_PER_HOUR`, `skipAfterSeconds`, …). Changing an ad
network is therefore a data change.

`AdEvent` stores the full funnel. `userId` is set **only** when advertising
consent was granted; otherwise the row carries just `sessionHash`.

Indexes: `(placementId, eventType, createdAt)`, `createdAt`, `adId`, `userId`.

### `AnalyticsEvent`

First-party telemetry. No raw IP, no raw user-agent, no device id — only a
salted `sessionHash`, and even that is dropped when analytics consent is absent.
`props` is JSON capped to 20 primitive values.

Indexes: `(type, createdAt)`, `(movieId, type)`, `createdAt`, plus a covering
index for the dashboard's daily rollup.

### `ConsentRecord`

Append-only history of consent decisions, per user or per anonymous session,
with the policy `version`. Bumping `CONSENT_VERSION` invalidates older
decisions, which is how a policy change re-asks everyone.

### `AuditLog`

Append-only trail of privileged and security-relevant actions: `actorId`,
`action`, `entity`, `entityId`, JSON `meta`, hashed IP. Writes are
fire-and-forget — an audit failure is logged but never breaks the operation.

## Migrations

```
20260823033820_init             all tables, enums, relations, base indexes
20260823040000_search_indexes   pg_trgm + GIN indexes, partial and covering
                                indexes for the hot paths
```

The second migration installs `pg_trgm` **into `public`** and qualifies the
operator classes (`public.gin_trgm_ops`) so the indexes also build inside the
test schema, where `search_path` does not include `public`.

Without trigram indexes, `ILIKE '%term%'` cannot use an index at all; with them
catalogue search stays an index scan as the catalogue grows.

```bash
pnpm db:migrate          # create + apply (development)
pnpm db:migrate:deploy   # apply only (production, CI)
pnpm db:reset            # drop, re-migrate, re-seed
```

## Seed

`apps/api/prisma/seed.ts` is idempotent and creates:

- 10 genres, 44 placeholder films and 6 placeholder series (with seasons and
  episodes), 4 renditions each — 1080p Premium-only;
- 10 users across all four roles, 5 subscriptions in different states;
- watch history, favourites, 7 ad placements;
- ~2 weeks of analytics and ad events so the dashboard renders real curves.

Randomness is a seeded PRNG, so re-seeding reproduces the same demo data.

All catalogue metadata is fictional; the playable assets are openly licensed
sample streams, each carrying its attribution in `licenseNote`.

## Operational notes

**Growth.** `AnalyticsEvent` and `AdEvent` dominate. At real volume, partition
them by month and drop old partitions, or roll them up nightly into a summary
table and keep raw rows for 30–90 days.

**Backups.**

```bash
pg_dump --format=custom --file=streambox-$(date +%F).dump "$DATABASE_URL"
pg_restore --clean --if-exists --dbname="$DATABASE_URL" streambox-*.dump
```

Test a restore regularly; an untested backup is a guess.

**Read replicas.** Reporting queries (dashboard, ad stats) are the natural
candidates to move to a replica — they are the only queries that scan large
event tables.
