# syntax=docker/dockerfile:1

# --- deps: install all dependencies for the build ---
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# --- build: produce the adapter-node server (no runtime secrets required) ---
FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# --- runtime: minimal production image ---
FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    PROTOCOL_HEADER=x-forwarded-proto \
    HOST_HEADER=x-forwarded-host

RUN apk add --no-cache curl

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --from=build /app/build ./build
COPY scripts ./scripts
# db-seed.js imports the shared password module directly.
COPY src/lib/server/auth ./src/lib/server/auth
COPY drizzle ./drizzle

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
	CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1

CMD ["sh", "-c", "node scripts/db-init.js && node scripts/db-seed.js && node build/index.js"]
