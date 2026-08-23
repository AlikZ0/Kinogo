#!/bin/sh
# Applies pending migrations before the API starts serving.
#
# `migrate deploy` is idempotent and never generates new migrations, so it is
# safe to run on every boot. Set RUN_MIGRATIONS=false to hand that job to a
# dedicated release step instead.
set -e

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "[entrypoint] applying database migrations"
  pnpm exec prisma migrate deploy
fi

if [ "${RUN_SEED:-false}" = "true" ]; then
  echo "[entrypoint] seeding demo data"
  node dist/seed.js || echo "[entrypoint] seed failed (continuing)"
fi

echo "[entrypoint] starting: $*"
exec "$@"
