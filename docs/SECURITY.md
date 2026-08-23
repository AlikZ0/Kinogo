# Security

## Authentication

**Passwords** are hashed with Argon2id (`memoryCost` 19 MiB, `timeCost` 2), the
OWASP-recommended shape. Plaintext is never stored or logged, and the log
redactor strips `password`, `currentPassword`, `newPassword`, `token`,
`refreshToken`, `authorization` and `cookie`.

**Access tokens** are short-lived JWTs (`JWT_ACCESS_TTL`, default 15 min)
carrying only `sub`, `role` and `plan`. The browser keeps them in memory —
never in `localStorage` — so an XSS bug cannot exfiltrate a long-lived
credential.

**Refresh tokens** are opaque random strings (48 bytes, base64url) delivered as
an httpOnly, `SameSite=Lax` cookie. Only `sha256(token)` is stored, so a
database leak cannot be replayed. Rotation is mandatory: every refresh issues a
new token and revokes the old one.

**Theft detection.** All tokens from one login share a `family`. Replaying an
already-rotated token means the token leaked, so the entire family is revoked
and the user must sign in again. This is the single most valuable property of the
design and it is covered by tests.

**Authoritative identity.** The token carries the role and plan, but the API
re-reads them (cached 30 s in Redis) on every authenticated request. A revoked
admin or an expired subscription therefore takes effect in seconds, not at token
expiry. Role changes and deactivations explicitly drop that cache and revoke
sessions.

**Account enumeration** is closed on every surface: login verifies against a
throwaway Argon2 hash for unknown emails so the timing profile is flat, and
`/auth/forgot-password` always answers success.

## Authorisation

Four roles, ranked:

| Role | Grants |
| --- | --- |
| `USER` | Own library, playback, subscription |
| `MODERATOR` | Catalogue and genre editing, placements, dashboard |
| `ADMIN` | Everything above plus delete and user administration |
| `SUPER_ADMIN` | Everything, including modifying admin accounts |

Enforcement is server-side (`app.requireRole`), and the admin UI only *hides*
what the API already refuses. Guard rails:

- nobody may grant a role above their own;
- only a `SUPER_ADMIN` may modify an admin-level account;
- nobody may deactivate themselves;
- a role change or deactivation revokes that account's sessions immediately.

## Transport and headers

`@fastify/helmet` sets `X-Content-Type-Options`, `X-Frame-Options`,
`Referrer-Policy`, a strict CSP for the JSON API, and HSTS in production. Nginx
adds a baseline for every response including static assets.

**CORS** is a strict allow-list from `CORS_ORIGINS` with credentials enabled.
An unknown origin is refused rather than reflected.

**CSRF.** The refresh cookie is `SameSite=Lax`, which already blocks cross-site
form posts. On top of that, endpoints that accept the cookie as their only
credential (`/auth/refresh`, `/auth/logout`) require a double-submit token: the
`X-CSRF-Token` header must equal the readable `sb_csrf` cookie. Bearer-authenticated
requests are exempt because a third-party site cannot attach the header.

## Input validation

Every request body, query and parameter is parsed with Zod at the route
boundary, so a handler never sees unvalidated input. Beyond types:

- free text is trimmed and stripped of control characters;
- analytics `props` accept primitives only, which blocks accidental PII objects;
- upload endpoints check MIME type and size, and storage keys are resolved
  against the storage root to block traversal;
- integer inputs are bounded (`progressSeconds ≤ 86400`, `perPage ≤ 60`).

**SQL injection** is structurally prevented: Prisma parameterises everything,
and the two raw queries use tagged templates with bound parameters. A search for
`'; DROP TABLE "Movie"; --` is just a search that returns nothing (there is a
test for it).

**XSS.** The API is a JSON API and stores text verbatim; escaping belongs to the
renderer. Vue interpolates as text, and the codebase contains no `v-html`. The
one place markup is generated — the SVG artwork endpoint — XML-escapes every
interpolated value.

## Rate limiting

| Scope | Default |
| --- | --- |
| Global | 300 / minute |
| `/auth/*` | 10 / minute |
| Autocomplete | 120 / minute |
| Player progress | 240 / minute |
| Event ingestion | 300 / minute |
| Health | exempt |

Buckets are keyed by user id when authenticated, otherwise by hashed IP, and are
shared across API instances through Redis. Nginx adds a coarser edge limit in
front. Exceeding a limit returns `429` with the standard error envelope.

## Playback protection

Manifest URLs are signed and short-lived (`VIDEO_URL_TTL_SECONDS`), optionally
bound to a pseudonymous viewer id, and validated at the edge before reaching
storage — so a shared link stops working and hotlinking is useless. The signing
key never leaves the server. Player pages are never SSR-cached, so a signed URL
cannot leak into a cached HTML document.

The plan ceiling is applied when selecting the rendition *and* inside the
player's ABR capping, so a modified client cannot pull a Premium rendition. The
API also refuses outright when every rendition is above the viewer's plan.

## Audit trail

`AuditLog` records privileged and security-relevant actions — logins, failed
logins, refresh-token reuse, password changes, every admin mutation, uploads —
with actor, entity, JSON metadata and a hashed IP. Append-only, and surfaced in
the admin panel. Writes are fire-and-forget so an audit failure never breaks the
operation it describes.

## Secrets

`packages/config/src/env.ts` validates the environment at boot and **refuses to
start** in production when a secret is shorter than 32 characters or still holds
its `change-me` example value. Secrets are never sent to the browser:
`runtimeConfig.public` carries only public values, and the API key of every
provider stays server-side.

```bash
openssl rand -base64 48   # JWT_SECRET, JWT_REFRESH_SECRET, COOKIE_SECRET,
                          # VIDEO_SIGNING_KEY, ANALYTICS_SALT
```

Rotating `JWT_SECRET` invalidates access tokens (clients refresh transparently);
rotating `JWT_REFRESH_SECRET` or `COOKIE_SECRET` signs everyone out. Rotating
`ANALYTICS_SALT` breaks the link between old and new pseudonymous data — which
is sometimes exactly what you want.

## Dependency hygiene

```bash
pnpm audit --prod
pnpm outdated -r
```

`pnpm.onlyBuiltDependencies` in the root manifest limits which packages may run
install scripts.

## Threats considered, and the answer

| Threat | Mitigation |
| --- | --- |
| Credential stuffing | Argon2id, auth rate limit, flat login timing, audit trail |
| Session theft via XSS | Access token in memory; refresh cookie httpOnly |
| Stolen refresh token | Mandatory rotation + family revocation on reuse |
| CSRF | `SameSite=Lax` + double-submit token on cookie-only endpoints |
| Privilege escalation | Server-side RBAC, role-grant ceiling, session revocation |
| Entitlement bypass | Server-side rendition selection + ABR capping |
| Stream hotlinking | Short-lived signed URLs validated at the edge |
| Ad fraud / spoofed events | Server-recorded request/load, viewability rule, per-session caps |
| PII leakage in telemetry | Salted hashes only; primitives-only props; consent gating |
| Enumeration | Uniform responses on login and password reset |
| DoS | Layered rate limits, body size cap, bounded queries and pagination |
| Cache poisoning of personal data | Personal routes never SSR-cached; consent rendered client-only |

## Reporting a vulnerability

Email `security@streambox.local` with reproduction steps. Please do not open a
public issue for an unpatched vulnerability.
