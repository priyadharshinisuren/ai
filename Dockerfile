# ShopOn API (NestJS + Prisma) — production image for Railway.
# Build context is this folder (app/, the monorepo root). Only the
# @shopon/api workspace is installed; the Expo mobile app is not built
# here (it deploys to Vercel separately — see README).
#
#   docker build -t shopon-api .
#   docker run --rm -p 3000:3000 --env-file apps/api/.env shopon-api

# ---------- build ----------
FROM node:22-bookworm-slim AS build
WORKDIR /app
# Prisma engines need OpenSSL + CA certs on slim images.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Manifests first so the install layer caches. apps/mobile/package.json
# is copied only so npm workspaces + the lockfile validate; its deps are
# not installed (--workspace=@shopon/api).
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/mobile/package.json apps/mobile/package.json
RUN npm ci --workspace=@shopon/api --include-workspace-root=false --no-audit --no-fund

COPY apps/api/prisma apps/api/prisma
COPY apps/api/src apps/api/src
COPY apps/api/tsconfig.json apps/api/tsconfig.build.json apps/api/nest-cli.json apps/api/
# Generate the Prisma client, then compile TypeScript to apps/api/dist.
# Dummy URLs: generate does not connect, but the schema reads env vars.
RUN cd apps/api \
  && DATABASE_URL="postgresql://build:build@localhost:5432/build" \
     DIRECT_URL="postgresql://build:build@localhost:5432/build" \
     npx prisma generate \
  && npm run build

# ---------- runtime ----------
FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Production deps only. `prisma` is a runtime dependency on purpose:
# the entrypoint runs `prisma migrate deploy` on container start.
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/mobile/package.json apps/mobile/package.json
RUN npm ci --workspace=@shopon/api --include-workspace-root=false \
      --omit=dev --no-audit --no-fund \
  && npm cache clean --force

COPY apps/api/prisma apps/api/prisma
# Regenerate the client against the runtime node_modules.
RUN cd apps/api \
  && DATABASE_URL="postgresql://build:build@localhost:5432/build" \
     DIRECT_URL="postgresql://build:build@localhost:5432/build" \
     npx prisma generate
COPY --from=build /app/apps/api/dist apps/api/dist
COPY docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x docker-entrypoint.sh && chown -R node:node /app

USER node
# Railway injects PORT; 3000 is only the local-docker default.
EXPOSE 3000
ENTRYPOINT ["./docker-entrypoint.sh"]
