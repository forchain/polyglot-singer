# Spec: singuage — PostgreSQL 16 + Standalone Auth + MiniMax + Coolify

## Problem Statement

`forchain/polyglot-singer` is a SvelteKit lyric-analysis app that currently cannot be deployed as a self-contained Docker service on Coolify:

1. **Auth is hard-wired to Supabase.** `src/hooks.server.ts` creates a Supabase client from `SUPABASE_URL` / `SUPABASE_ANON_KEY` at module load, reads `sb-access-token` cookies, and mirrors users into the Drizzle `users` table. `src/lib/server/supabase.ts`, `src/lib/supabaseClient.ts`, `src/routes/auth/+page.svelte`, `src/routes/auth/logout/+page.svelte`, and `src/lib/components/Navigation.svelte` all depend on `@supabase/supabase-js`. Worse, `src/routes/auth/+page.svelte:5-6` ships hardcoded personal credentials (`outliertony@gmail.com` / `999999999`) and logs tokens to the browser console. A native PostgreSQL deployment has no Supabase Auth service to call.
2. **Build-time env imports break Docker builds.** `$env/static/private` is imported in `src/hooks.server.ts:3`, `src/lib/server/supabase.ts:2`, `src/lib/server/database/connection.ts:3`, and `src/lib/server/services/ai-config.ts:4-11`. Static private vars are inlined at `vite build` time; when the Docker build stage has no runtime env vars (Coolify injects them only into the running container), SvelteKit throws "is not exported by virtual:env/static/private" or builds an artifact with empty credentials. `vite.config.ts:12-15` additionally injects `VITE_SUPABASE_*` defines that become meaningless once Supabase is removed.
3. **Lucia v3 is already wired but unused.** `src/lib/server/services/auth-service.ts` constructs a `Lucia` with `@lucia-auth/adapter-postgresql` against the existing `users` / `sessions` tables, but nothing imports it. `sessions` (`id text`, `user_id uuid`, `expires_at timestamp`) is already present in `drizzle/0000_pink_blonde_phantom.sql`, and `drizzle/meta/0008_snapshot.json` confirms the journaled schema. Migration `0001_concerned_post.sql` *dropped* `hashed_password`, so there is currently no way to verify a password locally.
4. **AI startup is fragile and provider defaults are wrong.** `src/lib/server/services/ai-service.ts:8-20` calls `getAIConfig()` and `new OpenAI(...)` at module scope and throws when the API key is absent; `word-grammar-service.ts:5` imports it, so even a healthcheck that touches grammar analysis crashes at import. `ai-config.ts` hardcodes Doubao as the default, uses static imports for Doubao/DeepSeek and raw `process.env` for OpenAI/custom (contradicting the repo's `.cursor/rules/sveltekit-env.mdc`), and sets `temperature: 0.3` without clamping. MiniMax reasoning models return `<think>...</think>` blocks and ```json fences that `JSON.parse` (ai-service.ts:87, :411) cannot handle.
5. **No self-hosted runtime.** `svelte.config.js:9` uses `@sveltejs/adapter-vercel`; there is no Dockerfile, no health endpoint, no idempotent startup init/seed, and no local Compose stack. Default DB name is still `polyglot_singer`.
6. **Branding is still "Polyglot Singer"** in `package.json`, `<title>`/meta tags, navigation, home/footer, demo/library/analyze/history pages, `env.example`, and `README.md`.

The goal is to turn this repo into **singuage**: a branded, single-container SvelteKit app backed by Coolify PostgreSQL 16, with native username/password auth, a usable seeded demo account, MiniMax domestic token-plan AI as the default, and no cloud-vendor lock-in.

## Solution

Replace the Supabase auth path with PostgreSQL-native authentication (scrypt password hashes + Lucia v3 sessions in the existing `sessions` table), make every runtime secret read through `$env/dynamic/private`, add MiniMax as the default OpenAI-compatible provider with import-safe AI clients and robust JSON extraction, and ship an adapter-node Docker image whose entrypoint runs idempotent schema init + seed before serving. Rebrand all user-visible and configuration surfaces to `singuage`.

The result must satisfy: `npm run check`, `npm run build`, `npm test` (Vitest), and `docker build` / `docker compose up` smoke test ending in a `200` from `/api/health` and a successful login with the seeded demo account.

## User Stories

- As a **Coolify operator**, I provide only `DATABASE_URL` (from the Coolify PostgreSQL 16 resource), `MINIMAX_API_KEY`, `SESSION_SECRET`, and `PUBLIC_APP_URL`; `docker build` succeeds with no secrets present at build time, and the container starts against an empty database.
- As a **new visitor**, I can open `/auth` (or `/login` / `/register`, which redirect there), register with email + password + username, and be signed in via an HttpOnly session cookie; my password is never stored in plaintext and never logged.
- As the **site owner**, immediately after deployment I can log in with `demo@singuage.app` / `SinguageDemo123!` (overridable via `SEED_USER_*`) and use Analyze, Library, Gallery, History, Profile, Settings, and Recordings without a third-party auth provider.
- As a **returning visitor**, my session survives restarts of the app container because it lives in PostgreSQL, and it is marked `Secure` when `PUBLIC_APP_URL` is HTTPS behind the Coolify reverse proxy.
- As a **user in China using the MiniMax domestic token plan**, analysis and word-grammar requests go to `https://api.minimaxi.com/v1` with `MiniMax-M3.1-Flash` by default, and `<think>` reasoning / ```json fences never break JSON parsing.
- As a **developer**, I can keep using Doubao, DeepSeek, OpenAI, Anthropic, Google, Ollama, or custom providers simply by setting `AI_PROVIDER` and the matching dynamic env vars.
- As a **developer**, I can run `npm run db:init` and `npm run db:seed` repeatedly against the same database with no errors, duplicate users, or password overwrites.
- As an **operator**, I can check `GET /api/health` for app liveness plus a real `SELECT 1` against PostgreSQL, getting `503` when the DB is unreachable so Coolify can restart or gate traffic.
- As a **user**, every visible surface says "singuage", including the browser title, social meta tags, navigation logo, home page, footer, demo/library/analyze/history pages, and README.

## Implementation Decisions

### 1. Runtime configuration (all `$env/static/private` removed)

- Replace every `$env/static/private` import with `import { env } from '$env/dynamic/private'` and read values inside functions/call sites:
  - `src/hooks.server.ts` — drop Supabase entirely; read no secrets at import time.
  - `src/lib/server/supabase.ts` — **delete** (no callers remain).
  - `src/lib/server/database/connection.ts` — use `env.DATABASE_URL || 'postgresql://localhost:5432/singuage'`; keep exporting `db`, `pg`, `schema`, `databaseType`.
  - `src/lib/server/services/ai-config.ts` — read all provider keys/models from `env`.
  - `vite.config.ts` — remove the `VITE_SUPABASE_*` `define` block; `define` is unnecessary for dynamic private env.
- Update `.cursor/rules/sveltekit-env.mdc`: keep the ban on ad-hoc `process.env` in SvelteKit server modules, but state that **runtime** secrets must use `$env/dynamic/private` (static private is inlined at build and is incompatible with runtime-injected Docker/Coolify env); `process.env` remains acceptable only in plain Node scripts (`scripts/*.js`, `drizzle.config.ts`).
- Keep `DATABASE_TYPE` support but treat `postgres` as the only deployed mode; the `supabase` string can remain as an alias in existing `databaseType` checks (`src/routes/api/analyze/+server.ts:66`) for compatibility, but no Supabase SDK remains.

### 2. Native PostgreSQL auth

- **Password hashing**: add a single ESM module usable by both SvelteKit code and plain Node scripts, e.g. `src/lib/server/auth/password.js` (plain `.js`, no `$lib` imports so `node scripts/db-seed.js` can import it). Use only Node built-ins:
  - `randomBytes(16).toString('hex')` salt, `scryptSync(password, salt, 64)` hash.
  - Stored format: `scrypt$<saltHex>$<hashHex>` in `users.password_hash`.
  - `verifyPassword(password, stored)` parses the format, re-derives with `scryptSync`, and compares with `crypto.timingSafeEqual`; guard equal buffer lengths and malformed hashes (return `false`, never throw). Cap password length (e.g. 128 chars) at input validation to avoid pathological scrypt input.
  - Zero extra native dependencies.
- **Schema**: add a new journaled Drizzle migration (e.g. `drizzle/0009_restore_password_hash.sql`) with `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "password_hash" text;` and add `passwordHash: text('password_hash')` to `users` in `src/lib/server/database/schema.ts`. Keep the column nullable-only in legacy rows; require it for all newly registered/seeded users. Do **not** resurrect the duplicate hand-written files (`0001_remove_hashed_password_from_users.sql`, `0002_add_voice_to_analyzed_lyrics.sql`, etc.) — they are not in `drizzle/meta/_journal.json` and conflict with generated migrations.
- **Sessions**: keep `src/lib/server/services/auth-service.ts` as the single Lucia v3 instance using `PostgresJsAdapter(pg, { user: 'users', session: 'sessions' })`. The existing table shape already matches Lucia. Configure the cookie:
  - `sessionCookie.name: 'singuage_session'`.
  - `secure` derived from HTTPS, not just `dev`: `secure = env.PUBLIC_APP_URL?.startsWith('https://') ?? !dev`.
  - `getUserAttributes` returns `{ username, email, displayName: display_name, createdAt: created_at }` so `locals.user` is a plain object with `id`, satisfying every consumer (`src/routes/api/analyze/+server.ts:31`, `api/recordings`, `api/user/preferences`, `api/analyze/history`, `profile/+page.svelte`).
- **`hooks.server.ts`**: replace Supabase logic with Lucia session validation:
  1. `const sessionId = event.cookies.get(lucia.sessionCookieName)`.
  2. If absent, `event.locals.user = null`.
  3. Otherwise `const { session, user } = await lucia.validateSession(sessionId)`; set `event.locals.user = user ?? null`.
  4. If `session && session.fresh`, set the refreshed cookie via `lucia.createSessionCookie(session.id)` and `event.cookies.set(cookie.name, cookie.value, { path: '.', ...cookie.attributes })`.
  5. If `!session`, set a blank cookie (`lucia.createBlankSessionCookie()`) and clear `locals.user`.
  6. Always `resolve(event)`; wrap DB validation in try/catch that logs and sets `locals.user = null` so the app stays up during a transient DB outage.
- **`src/app.d.ts`**: change `Locals.user` / `PageData.user` from `import('@supabase/supabase-js').User` to the Lucia `User` (`import('lucia').User`) plus explicit `{ id: string; username: string; email: string; displayName: string | null; createdAt: Date }`; remove `userSyncError` and `supabaseError`.
- **Auth API routes** (new, all validate bodies with `zod`, all return JSON):
  - `POST /api/auth/register` — `{ email, username, password }`; normalize email to lowercase, validate format/length, hash with scrypt, insert into `users`; catch unique violation (`23505`) and return a generic `409` ("Email or username already registered") so accounts cannot be enumerated; on success call `lucia.createSession(userId, {})` and set the session cookie; `201` with `{ user: { id, email, username } }`.
  - `POST /api/auth/login` — `{ email, password }`; look up by lowercase email, `verifyPassword`, on failure return a single generic `401` for unknown user *and* wrong password; create session + cookie; `200` with the same public user shape.
  - `POST /api/auth/logout` — `lucia.invalidateSession(sessionId)` when present, set blank cookie, `200 { success: true }` (idempotent).
  - `GET /api/auth/me` — return `200 { user: locals.user ?? null }`; `401`/`{ user: null }` is acceptable only if unauthenticated callers need it — prefer `200` with `null` so the UI can simply hydrate.
  - All session cookies are HttpOnly, `SameSite=lax`, `secure` per HTTPS detection, `path=/`; never put tokens in `document.cookie` or logs.
- **UI**: rewrite `src/routes/auth/+page.svelte` as a clean login/register toggle that POSTs to the new endpoints via `fetch`, shows inline errors, and redirects to `/library` on success. Remove all hardcoded credentials, token logging, and Supabase imports. Rewrite `src/routes/auth/logout/+page.svelte` to POST `/api/auth/logout` then navigate `/auth`. Keep `src/routes/login/+page.svelte` and `src/routes/register/+page.svelte` as thin redirects to `/auth` (they already do `goto('/auth')`). `src/lib/components/Navigation.svelte`: remove `supabaseClient` import and `onMount` user fetch; rely on `data.user` from `+layout.server.ts`; `logout()` becomes `await fetch('/api/auth/logout', { method: 'POST' }); goto('/auth')` (also fix the stale `handleSignOut()` → `/auth/signout` reference at line 22).
- **Delete** `src/lib/supabaseClient.ts` and remove `@supabase/supabase-js` from `package.json` dependencies.

### 3. Idempotent DB init + seed runner

- Add `scripts/db-init.js`: plain ESM, uses `postgres(env.DATABASE_URL)` directly (read from `process.env` with `dotenv`-free `.env` parsing matching `scripts/setup-database.js`, or simply rely on the container env). Execute idempotent SQL via `sql` template over one connection:
  - `CREATE TABLE IF NOT EXISTS` for all nine tables: `users`, `sessions`, `lyrics`, `learning_progress`, `user_preferences`, `analyzed_lyrics`, `word_grammar_analysis`, `recordings` (plus indexes/FKs with `IF NOT EXISTS` / `ON CONFLICT DO NOTHING` in `DO $$ ... EXCEPTION WHEN duplicate_object` blocks).
  - `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "password_hash" text;` and the other idempotent columns (`default_voices`, `is_public`). Use `gen_random_uuid()` (PostgreSQL 16 built-in; no `uuid-ossp` extension needed).
  - This bootstraps an empty Coolify database without requiring `drizzle-kit` in the runtime image; `npm run db:migrate` stays available for local schema evolution.
- Add `scripts/db-seed.js`: hash the seed password with the shared `password.js` module, then `INSERT INTO users (email, username, password_hash, display_name) VALUES (...) ON CONFLICT (email) DO NOTHING`. Never overwrite an existing user's password. Log the seeded credentials only when actually created. Defaults: `SEED_USER_EMAIL=demo@singuage.app`, `SEED_USER_PASSWORD=SinguageDemo123!`, `SEED_USER_USERNAME=demo`. Optionally create a default `user_preferences` row for the seed user with `ON CONFLICT (user_id) DO NOTHING`.
- `package.json` scripts: `db:init`, `db:seed`, `db:prepare` (`npm run db:init && npm run db:seed`), keep `db:migrate` / `db:generate`. Update `scripts/start.js` messages/branding and the stale `dev.db` / Supabase instructions so local dev no longer claims SQLite support.

### 4. MiniMax as default AI provider

- `src/lib/types/ai-providers.ts`: add `'minimax'` to the `AIProvider` union, `supportedProviders`, `providerDisplayNames` (`'MiniMax (MiniMax-M3.1-Flash)'`), and `providerInfo` (description, `requiresApiKey: true`, config URL for the domestic console).
- `src/lib/server/services/ai-config.ts`: rewrite to read **all** providers from `env` (no static imports, no stray `process.env`):
  - `defaultConfig.provider = env.AI_PROVIDER || 'minimax'`; `getAIConfig(provider?)` defaults to that value.
  - `providerConfigs.minimax = { provider: 'minimax', baseURL: env.MINIMAX_BASE_URL || 'https://api.minimaxi.com/v1', model: env.MINIMAX_MODEL || 'MiniMax-M3.1-Flash', detectionModel: env.MINIMAX_MODEL_DETECTION || 'MiniMax-M3.1-Flash' }`, with `apiKey: env.MINIMAX_API_KEY || ''`.
  - Doubao/DeepSeek/OpenAI/Anthropic/Google/local/custom keep their existing base URLs and model IDs but source keys/models from `env` (fallback to current defaults). This preserves all existing providers.
  - Add `clampTemperature(value, fallback = 0.3)` → `Math.min(1, Math.max(0.01, Number(value) || fallback))` and apply it in `AIConfig`, `analyzeToLyrics`, `detectLanguage` (0.1), and `analyzeWordGrammar` (0.3) so every request is in MiniMax's valid `(0.0, 1.0]`.
  - `validateAIConfig` stays but is only called at request time, never at import time.
- `src/lib/server/services/ai-service.ts`: remove the module-scope `getAIConfig()` / `new OpenAI()` / throw (lines 8-20) and the module-scope `openai` used by `detectLanguage` (line 197). Add a `getClient(config: AIConfig)` helper that constructs `new OpenAI({ apiKey, baseURL, timeout })` **inside** each call (`analyzeToLyrics`, `detectLanguage`, `analyzeWordGrammar`) after `getAIConfig(provider)` and `validateAIConfig`; return a clear runtime error (caught by existing handlers) when the key is missing. Importing the module must never throw.
- Add a shared JSON extraction helper, e.g. `src/lib/server/services/ai-json.ts`:
  - `stripAIJson(raw)` removes `<think>…</think>` blocks (greedy-safe, including trailing unclosed `<think>` tails), strips markdown fences (` ```json ... ``` ` / ` ``` ... ``` `), and trims incidental prose before the first `{` / after the last `}`.
  - `parseAIJson(raw)` runs `JSON.parse(stripAIJson(raw))`, falling back to `jsonrepair(stripAIJson(raw).replace(/""/g, '"'))`, then `JSON.parse` again; throws a descriptive error on failure.
  - Use it in `analyzeToLyrics` (replacing lines 86-99), `analyzeWordGrammar` (lines 409-421), `detectLanguage` (strip fences from "en" responses), and `word-grammar-service.ts` consumers. Keep existing `jsonrepair` dependency.
- `src/lib/components/AIProviderSelector.svelte`: change default `selectedProvider` to `'minimax'`. `src/routes/analyze/+page.svelte:26` and `src/routes/api/analyze/+server.ts:13` (zod default) likewise switch to `'minimax'`. To surface the configured private default to the browser without leaking keys, return `aiProvider: getAIConfig().provider` from `src/routes/+layout.server.ts` and initialize page defaults from `data.aiProvider` where available.
- `env.example` **and** `.env.example` (the latter does not exist yet): set `AI_PROVIDER=minimax`, add `MINIMAX_API_KEY`, `MINIMAX_BASE_URL=https://api.minimaxi.com/v1`, `MINIMAX_MODEL=MiniMax-M3.1-Flash`, `MINIMAX_MODEL_DETECTION=MiniMax-M3.1-Flash`, add `PUBLIC_APP_NAME=singuage`, `PUBLIC_APP_URL`, `SESSION_SECRET`, `DATABASE_URL=postgresql://singuage:...@localhost:5432/singuage`, the four `SEED_USER_*` defaults, and all other provider vars as commented examples; remove Supabase vars. Never commit real keys.

### 5. Docker / Coolify readiness

- `svelte.config.js`: import `node` from `@sveltejs/adapter-node` and replace `vercel()`; add `@sveltejs/adapter-node` to devDependencies and remove `@sveltejs/adapter-vercel` (and unused `@sveltejs/adapter-auto`).
- New `src/routes/api/health/+server.ts` (`GET`): run `await pg\`select 1\`` against the live `pg` instance from `connection.ts`; `200` JSON `{ status: 'ok', app: 'singuage', db: 'connected', timestamp: new Date().toISOString() }` on success; `503` JSON `{ status: 'error', app: 'singuage', db: 'disconnected', timestamp, error }` on failure. No AI imports, so it works with no `MINIMAX_API_KEY`.
- New multi-stage `Dockerfile` (Node 20 Alpine or Slim):
  1. `deps`: `npm ci`, copy manifests first for layer caching.
  2. `build`: copy sources, `npm run build` (no env secrets needed now).
  3. `runtime`: `NODE_ENV=production`, copy `build/`, `node_modules` (prod-only via `npm ci --omit=dev` if scripts have no dev-only imports), `package.json`, `scripts/`, `drizzle/`; `ENV HOST=0.0.0.0 PORT=3000 PROTOCOL_HEADER=x-forwarded-proto HOST_HEADER=x-forwarded-host`; `EXPOSE 3000`; `HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1` (use `curl` if slim); `CMD ["sh", "-c", "node scripts/db-init.js && node scripts/db-seed.js && node build/index.js"]`.
  - `PROTOCOL_HEADER` / `HOST_HEADER` let `event.url` see the external HTTPS host behind Coolify's reverse proxy, which also drives the secure-cookie decision alongside `PUBLIC_APP_URL`.
- New `.dockerignore`: `node_modules`, `.svelte-kit`, `build`, `.git`, `.env`, `.env.*`, `*.log`, `docs`, `tests`/`*.test.*`, `.vercel`, `.idea`, `coverage`.
- New `docker-compose.yml` for local testing: `postgres:16-alpine` service `singuage-db` with `POSTGRES_DB=singuage`, `POSTGRES_USER`/`POSTGRES_PASSWORD` supplied via `${...:?}` interpolation or `env_file: .env` (no plaintext in committed YAML), a named volume, and `pg_isready` healthcheck; `app` service built from the Dockerfile, `depends_on: condition: service_healthy`, `DATABASE_URL=postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@singuage-db:5432/singuage`, `MINIMAX_API_KEY=${MINIMAX_API_KEY}`, `PUBLIC_APP_URL`, `SESSION_SECRET`, `PORT=3000`, published `3000:3000`.

### 6. Branding

- `package.json`: `"name": "singuage"`, version/private unchanged; default DB name `singuage` in `connection.ts`, `drizzle.config.ts`, `env.example`, `.env.example`, `docker-compose.yml`.
- Replace visible strings (`Polyglot Singer` → `singuage`, `polyglot-singer` → `singuage` where user-facing): `src/routes/+layout.svelte:14,31` (title + footer), `src/routes/+page.svelte:14,93`, `src/routes/demo/+page.svelte:406-407`, `src/routes/library/+page.svelte:37`, `src/routes/analyze/+page.svelte:195`, `src/routes/analyze/history/[id]/+page.svelte:26`, `src/app.html:7,12,13,18,19` (description, og/twitter title + description), `src/lib/components/Navigation.svelte:56`, and `README.md` (all 10 occurrences, including Supabase/setup instructions rewritten for PostgreSQL 16, standalone auth, MiniMax, Docker and Coolify).
- Keep `X-Client-Info` style internal identifiers consistent only where they remain; no Supabase client remains to carry one.

## Testing Decisions

- **Vitest unit tests** (existing suites at `src/lib/server/services/__tests__/` are the home for AI tests; add new sibling files):
  - `ai-config`: `getAIConfig()` / `getAIConfig('minimax')` returns provider `minimax`, base URL `https://api.minimaxi.com/v1`, model and detection model `MiniMax-M3.1-Flash` when `MINIMAX_*` are unset; env overrides win; `AI_PROVIDER` changes the default; Doubao/DeepSeek/OpenAI/Anthropic/Google/local/custom still resolve; `clampTemperature` maps `0`, negative, `NaN`, `2` into `(0, 1]`.
  - JSON stripping: `<think>reasoning</think>{"summary":...}`, ```json fenced output, unclosed `<think>` tail, and prose-wrapped JSON all parse via `parseAIJson`; `jsonrepair` fallback still handles malformed-but-repairable JSON.
  - Import safety: importing `ai-service.ts` with no `MINIMAX_API_KEY` set does not throw (mock OpenAI and clear env).
  - `password.js`: hash format `scrypt$...$...`, two hashes of the same password differ (random salt), `verifyPassword` returns true for correct / false for wrong password, malformed stored hashes and length-mismatched buffers return `false` without throwing.
  - Auth/session route contracts: unit-test handlers with mocked `lucia`, `db`, `locals`, and `cookies` — register creates user + session and `201`, duplicate email/username gives generic `409` without revealing which, wrong password and unknown email both give the same `401`, logout invalidates the session and returns a blank cookie with `HttpOnly`/`SameSite=lax`, `/api/auth/me` returns `200 { user }` or `null`. Assert no password/hash/token appears in any response body.
  - DB init/seed idempotency: against a disposable PostgreSQL 16 test DB (Compose service or testcontainer), run init+seed twice; assert all nine tables and `users.password_hash` exist, one demo user exists, and re-seeding does not change its password hash (e.g. verify a deliberately changed hash is preserved).
  - Health handler: mocked `pg` resolves → `200` body exactly matches `{ status: 'ok', app: 'singuage', db: 'connected', timestamp }`; rejection → `503` with `db: 'disconnected'`.
  - `hooks.server.ts`: with no cookie `locals.user === null`; with a valid session id `locals.user` has `id/email/username`; with an expired session a blank cookie is set.
- **Static checks**: `npm run check` (`svelte-check`) must pass with the new `app.d.ts` and Lucia types; `npm run build` (`vite build`) must succeed with **no** `.env` file present, proving static-private imports and module-scope AI validation are gone.
- **Docker verification**: `docker build -t singuage .`; `docker compose up -d` with a local `.env` (gitignored), then `curl -fsS localhost:3000/api/health` → `200`, `curl` `/api/auth/login` with seed credentials → `200` + `set-cookie`, and repeat container start to prove init/seed idempotency. Remove generated test artifacts afterwards.

## Out of Scope

- Email verification, password reset, OAuth/SSO, MFA, refresh-token rotation beyond Lucia defaults, rate limiting / brute-force lockout, and account deletion UI (schema already cascades sessions/preferences/recordings).
- PostgreSQL high availability, backups, connection pooling (PgBouncer), and Coolify resource provisioning itself — the operator supplies `DATABASE_URL`.
- Changing the lyric-analysis prompt structure, the `franc`/TTS/audio-cache front-end behavior, or the recording upload UX.
- Rewriting the nine existing journaled Drizzle migrations or deleting their duplicate hand-written counterparts (they are simply ignored by `drizzle-kit migrate`); the new bootstrap is additive.
- Removing every non-MiniMax provider; they remain available through dynamic env vars.
- Generating a real `og-image.png` / favicon redesign, or translating UI copy away from the current mixed English/Chinese style beyond the name change.
- Creating GitHub issues, CI/CD pipelines, or publishing images to a registry.

## Further Notes

- **Existing bugs worth fixing while touching the code:**
  - `src/routes/api/analyze/+server.ts:61` inserts a `voice` field into `analyzedLyrics`, but the journaled schema dropped `voice` in `0004_perfect_saracen.sql` and `schema.ts` has no such column. Drizzle silently ignores unknown keys on insert, so this is currently harmless, but remove the stale key (voice is now in `user_preferences.default_voices`).
  - `src/lib/components/Navigation.svelte:22` calls `goto('/auth/signout')`, a route that does not exist; consolidate to the new `/api/auth/logout` flow.
  - `src/routes/auth/+page.svelte:14,21,26-31` logs email/password and access/refresh tokens; delete these entirely (security issue, not just branding).
  - `analyzedLyrics.userId` is `text` (historically anonymous) while native users have `uuid` ids; comparisons like `row[0].userId !== user.id` (`api/analyze/history/[id]/voice/+server.ts:15`) work because both become strings at runtime, but seed/register must store `user.id` as a plain UUID string and tests should cover this.
- **Why a separate idempotent bootstrap instead of `drizzle-kit migrate` at container start:** `drizzle-kit` is a devDependency, the repo has duplicate same-numbered migration files not tracked by `_journal.json`, and `drizzle-kit migrate` is not transactional across all cases. Plain `CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS` SQL executed through `postgres` makes cold starts deterministic and keeps the runtime image small; `npm run db:migrate` remains for developers.
- **Ordering constraint:** `db-init.js` must create `users` before `db-seed.js` inserts the demo account, and the Docker `CMD` chains them before `node build/index.js` (`node build` also resolves to `build/index.js`, but the explicit path is clearer). If `DATABASE_URL` is temporarily unreachable, the health endpoint reports `503` rather than crashing the process.
- **Env precedence:** Coolify injects env into the container at run time; `$env/dynamic/private` reads `process.env` per request/adapter-node startup, so no values are baked into `build/`. The `.env` file is only for local dev and Compose, and remains gitignored.
- **Cookie security behind the proxy:** `PUBLIC_APP_URL=https://...` (plus `PROTOCOL_HEADER=x-forwarded-proto` / `HOST_HEADER=x-forwarded-host`) produces `Secure` session cookies; local `http://localhost` development must leave `PUBLIC_APP_URL` as HTTP or cookies will not be stored.
- **Migration of existing Supabase-era data is out of scope:** existing `users` rows have `password_hash = NULL` and cannot log in until an operator resets them; the seed account is the documented post-deploy login path.
