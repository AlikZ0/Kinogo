# Privacy

The user-facing policy lives at `/privacy`, `/cookie-policy` and `/advertising`.
This document is the engineering view: what is actually stored, where, and why.

## Design rules

1. **Collect the minimum.** No name, no phone number, no address, no payment
   details (the payment provider holds those).
2. **Pseudonymise at the boundary.** IPs, user agents and session ids are salted
   and hashed in the request pipeline; the raw values never reach a table.
3. **Consent gates the third parties, not the service.** Declining analytics or
   advertising degrades nothing a viewer cares about.
4. **First-party analytics stay first-party.** `AnalyticsProvider` writes to our
   own database; forwarding to an ad platform is a different interface entirely.

## What is stored

| Data | Table | Purpose | Retention |
| --- | --- | --- | --- |
| Email | `User` | Identity, password reset, service notices | Until deletion |
| Argon2id hash | `User` | Sign-in | Until changed or deleted |
| Display name (optional) | `User` | UI | Until cleared |
| Terms acceptance timestamp | `User` | Compliance evidence | Until deletion |
| Watch progress | `WatchHistory` | Resume, "continue watching" | Until cleared by the user |
| Favourites | `Favorite` | The saved list | Until removed |
| Subscription state | `Subscription` | Entitlement, billing history | Statutory billing retention |
| Refresh token hash + hashed UA/IP | `RefreshToken` | Session management, theft detection | Until expiry, then pruned |
| Salted session hash | `AnalyticsEvent`, `AdEvent`, `ConsentRecord` | Frequency capping, measurement | Rolling window |
| Salted IP hash | `AuditLog` | Abuse investigation | Short |
| Consent decisions | `ConsentRecord` | Proof of consent | Append-only history |
| Admin actions | `AuditLog` | Accountability | Long-lived by design |

Never stored anywhere: raw IP addresses, raw user-agent strings, device
identifiers, advertising ids, precise location, payment instrument data.

## Pseudonymisation

```ts
pseudonymise(value, ANALYTICS_SALT)  // HMAC-SHA256, truncated to 32 hex chars
```

Applied in the `identity` plugin before any handler runs. The salt is a server
secret; rotating it severs the link between old and new data.

The browser's session id is a random value in `localStorage`, sent as
`X-Session-Id`. It is *not* a cookie and never leaves as-is — the server stores
only its hash. This is what lets ad frequency capping and analytics work without
a durable tracking identifier.

## Consent model

Three categories:

| Category | Default | Effect when withheld |
| --- | --- | --- |
| Essential | always on | — (sign-in, CSRF, consent record, playback preferences) |
| Analytics | off | Events are still counted, but `userId` and `sessionHash` are stripped, leaving anonymous aggregates |
| Advertising | off | No ad request is made, no ad SDK is loaded, slots stay empty or show first-party promotions |

Enforcement points:

- **Browser** — `useConsentStore` gates every ad request and lazily loads SDKs
  only after consent. Nothing third-party touches the first page load.
- **Transport** — every API call carries `X-Consent`.
- **Server** — `AdService` refuses to call a provider without advertising
  consent; `AnalyticsService` strips visitor-linked fields without analytics
  consent; `AdService` attaches `userId` to ad events only with advertising
  consent.

The decision is stored in a first-party cookie (so SSR and the very first render
know it) and mirrored to `ConsentRecord` for durable evidence. Bumping
`CONSENT_VERSION` invalidates existing decisions and re-asks everyone.

The banner presents "Accept all" and "Reject non-essential" with equal
prominence, plus per-category preferences — a real choice rather than a dark
pattern.

## Subject rights

| Right | How |
| --- | --- |
| Access / export | `GET /auth/me`, `/history`, `/favorites`, `/subscription` cover the account's data |
| Rectification | `PATCH /auth/me` |
| Erasure | Delete the `User` row: `WatchHistory`, `Favorite`, `Subscription` and tokens cascade; analytics and ad events keep `SET NULL` so aggregates survive without the person |
| Withdraw consent | Footer → cookie preferences, any time |
| Restriction / objection | Operational — contact the operator |

Clearing history (`DELETE /history`) is available to every user without asking
support.

## Third parties

| Party | Receives | Gate |
| --- | --- | --- |
| Ad network | What its SDK needs to serve and measure an ad | Advertising consent |
| Payment provider | Email and the plan, plus card data entered directly on its own page | Necessary for the contract |
| Video provider | The asset id being requested and a pseudonymous viewer hash | Necessary for the service |
| Object storage | Operator-uploaded artwork only | Necessary for the service |
| Mail provider | Email address and the message | Necessary for the service |

No account identifier, email address or watch history is sent to an ad network.

## Retention and housekeeping

`scripts/maintenance.mjs` prunes expired and revoked tokens and expires lapsed
subscriptions. Run it from cron (daily is fine).

At real volume, add a rollup + drop for `AnalyticsEvent` and `AdEvent`: keep raw
rows for 30–90 days, keep aggregates indefinitely. The dashboard already reads
through a service, so switching it to a summary table is a service change, not a
schema-wide rewrite.

## Children

Accounts are not intended for users below the age of valid consent in their
jurisdiction. Age ratings are attached to every title and shown on cards, detail
pages and in the catalogue filters.
