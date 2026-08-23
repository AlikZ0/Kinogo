# Deployment

## Topology

```
                    ┌──────────────┐
   Internet ───────►│ Load balancer │  TLS termination
                    └───────┬───────┘
                            │
                     ┌──────▼──────┐
                     │ Nginx       │  routing · cache · signed video URLs
                     └──┬───┬───┬──┘
                        │   │   │
              ┌─────────▼┐ ┌▼──────────┐ ┌▼──────────┐
              │ web × N  │ │ admin × 1 │ │ api × N   │
              └──────────┘ └───────────┘ └─┬───────┬─┘
                                            │       │
                                  ┌─────────▼┐ ┌────▼─────┐
                                  │ Postgres │ │  Redis   │
                                  └──────────┘ └──────────┘
              ┌──────────────────────────────────────────────┐
              │ CDN / video origin  (HLS manifests+segments) │
              └──────────────────────────────────────────────┘
```

## Docker Compose

```bash
cp .env.example .env
# Generate real secrets:
for key in JWT_SECRET JWT_REFRESH_SECRET COOKIE_SECRET VIDEO_SIGNING_KEY ANALYTICS_SALT; do
  echo "$key=$(openssl rand -base64 48)"
done

docker compose up -d --build
docker compose logs -f api
```

Everything is served through Nginx on `HTTP_PORT` (default 8080):

| Path | Target |
| --- | --- |
| `/` | web |
| `/admin/` | admin |
| `/api/` | api |
| `/api/placeholder/`, `/api/static/` | api, cached at the edge |
| `/vod/` | video origin, signature-validated |
| `/healthz` | Nginx itself |

Scale the stateless tiers:

```bash
docker compose up -d --scale api=3 --scale web=2
```

Postgres and Redis are single instances here. For production use managed
services or a replicated setup, and point `DATABASE_URL` / `REDIS_URL` at them.

## Migrations

The API entrypoint runs `prisma migrate deploy` on start
(`RUN_MIGRATIONS=true`), which is idempotent and never generates migrations.

With several API replicas, prefer a dedicated release step so exactly one
process migrates:

```bash
RUN_MIGRATIONS=false docker compose up -d api
docker compose run --rm -e RUN_MIGRATIONS=true api pnpm exec prisma migrate deploy
```

Load the demo catalogue once (never in production):

```bash
RUN_SEED=true docker compose up -d api
```

## Nginx and the video origin

The signing key must be templated into the config — nginx cannot read a secret
from the environment:

```bash
sed "s|__VIDEO_SIGNING_KEY__|${VIDEO_SIGNING_KEY}|" \
  infra/nginx/nginx.conf > /tmp/nginx.conf
# mount /tmp/nginx.conf instead of the template
```

Or template it in your image build / config-management step. Keep the rendered
file out of version control.

Mount packaged HLS output at `/srv/vod` (`VOD_DIR`, default `./storage/vod`):

```
storage/vod/
  my-film/
    master.m3u8
    0/stream.m3u8  0/seg-0001.ts …
    1/stream.m3u8  …
```

Then set the rendition's `hlsUrl` to `/my-film/master.m3u8` (relative → signed)
and `VIDEO_CDN_BASE_URL=https://your-host/vod`.

Using a CDN instead: point `VIDEO_CDN_BASE_URL` at it, drop the `/vod/`
location, and implement the CDN's own signing scheme in a `VideoProvider`.

## TLS

Either terminate at the load balancer (simplest — keep Nginx on port 80 inside
the network), or add a certificate to Nginx:

```nginx
server {
    listen 443 ssl http2;
    server_name streambox.example;
    ssl_certificate     /etc/letsencrypt/live/streambox.example/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/streambox.example/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;
    # … the location blocks from infra/nginx/nginx.conf …
}
server {
    listen 80;
    server_name streambox.example;
    return 301 https://$host$request_uri;
}
```

With TLS live, set `COOKIE_SECURE=true`, a real `COOKIE_DOMAIN`, and
`CORS_ORIGINS` to the exact https origins.

## Production checklist

**Secrets and config**

- [ ] Fresh `JWT_SECRET`, `JWT_REFRESH_SECRET`, `COOKIE_SECRET`,
      `VIDEO_SIGNING_KEY`, `ANALYTICS_SALT` (the API refuses example values)
- [ ] `NODE_ENV=production`, `COOKIE_SECURE=true`, real `COOKIE_DOMAIN`
- [ ] `CORS_ORIGINS` limited to your origins
- [ ] `PUBLIC_API_URL`, `WEB_URL`, `NUXT_PUBLIC_*` pointing at real hostnames

**Providers**

- [ ] `VIDEO_PROVIDER` + credentials; `VIDEO_CDN_BASE_URL` reachable
- [ ] `AD_PROVIDER` + `AD_CLIENT_ID`; ad unit paths set on each placement
- [ ] `PAYMENT_PROVIDER=stripe` with price ids and webhook secret; webhook
      pointed at `POST /subscription/webhook`
- [ ] `STORAGE_PROVIDER=s3` with bucket and credentials
- [ ] `MAIL_PROVIDER=smtp` (otherwise reset links only reach the log)

**Content and policy**

- [ ] Demo titles removed; real catalogue published
- [ ] Every title has a `licenseNote`
- [ ] Ad frequency policy reviewed
- [ ] Legal pages reviewed by counsel for your jurisdiction

**Operations**

- [ ] Postgres backups with a *tested* restore
- [ ] `scripts/maintenance.mjs` scheduled
- [ ] Log shipping (the API emits structured JSON)
- [ ] Alerts on `/health/ready`, error rate and p95 latency
- [ ] `pnpm audit --prod` in CI

## Health checks

| Endpoint | Use |
| --- | --- |
| `GET /health` | Liveness — restart the container if it fails |
| `GET /health/ready` | Readiness — remove from rotation if it fails; 503 when Postgres is unreachable, Redis reported but not fatal |

## Observability

The API logs one structured line per request with `requestId`, `userId`,
`method`, `path`, `statusCode` and `durationMs`; errors carry the same `errorId`
returned to the client, so a user report maps to a log line directly. Set
`LOG_LEVEL=info` in production (`debug` is noisy, `trace` logs SQL).

Worth alerting on: `AD_ERROR` rate (a broken creative or a network outage),
`auth.refresh_reuse_detected` (possible token theft), readiness failures, p95 on
`/watch/:id`.

## Maintenance job

```bash
node scripts/maintenance.mjs
# or inside compose:
docker compose exec api node dist/../../../scripts/maintenance.mjs
```

Prunes expired and revoked tokens and expires lapsed subscriptions. Daily is
plenty. Subscription expiry is also applied lazily on read, so a missed run
never grants free Premium.

## Zero-downtime updates

1. Build and push the new images.
2. Run migrations as a separate step (keep them backwards compatible with the
   running version — add columns before you use them, drop them a release later).
3. Roll `api`, then `web`/`admin`.
4. Watch `/health/ready` and the error rate before continuing.

Because the API is stateless and sessions live in Postgres, a rolling restart
does not sign anyone out.

## Where the bottleneck will be

| Symptom | Look at |
| --- | --- |
| Slow catalogue | Redis hit rate, then the `(status, …)` indexes |
| Slow search | pg_trgm indexes present? `EXPLAIN` the ILIKE query |
| Slow dashboard | Move reporting to a read replica; roll up event tables |
| Player buffering | Video CDN, not the API — the API only mints URLs |
| High API CPU | Add replicas; check Argon2 cost against your login rate |
