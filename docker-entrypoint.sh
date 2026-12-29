#!/bin/sh
# ShopOn API container start:
#   1. Apply pending Prisma migrations (idempotent — a no-op when the
#      database is already up to date). Uses DIRECT_URL (Neon direct /
#      non-pooled) when set, else falls back to DATABASE_URL.
#   2. Start the production server on $PORT (Railway injects it).
#
# Deliberately NO seeding here: the demo seed resets demo-account
# passwords and refreshes a live auction, so it must never run silently
# on every restart. Seed once, explicitly — see README
# "Deploy backend: Railway + Neon", step 5.
set -e

if [ -z "$DATABASE_URL" ]; then
  echo "ERROR: DATABASE_URL is not set. Set it in Railway -> Variables (Neon pooled string)." >&2
  exit 1
fi
export DIRECT_URL="${DIRECT_URL:-$DATABASE_URL}"

cd apps/api
echo "Applying database migrations (prisma migrate deploy)..."
npx prisma migrate deploy
echo "Starting ShopOn API on port ${PORT:-3000}..."
exec node dist/main.js
