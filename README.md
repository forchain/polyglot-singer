# singuage 🎵

*Learn languages through the songs you love.*

singuage is a SvelteKit lyric-analysis app: paste song lyrics and get word-by-word
translations, phonetic transcription, grammar notes, and pronunciation recordings —
backed by PostgreSQL 16 and MiniMax (with optional Doubao, DeepSeek, OpenAI, Anthropic,
Google, Ollama, and custom OpenAI-compatible providers).

It runs as a single container: native PostgreSQL auth, no third-party auth provider,
no cloud-vendor lock-in.

## Stack

- **SvelteKit 2** + Svelte 4, Tailwind CSS
- **PostgreSQL 16** via Drizzle ORM (`postgres-js`)
- **Lucia v3** sessions stored in PostgreSQL, scrypt password hashes
- **MiniMax domestic token plan** by default (`https://api.minimaxi.com/v1`), model `MiniMax-M3.1-Flash`
- **adapter-node** for Docker / Coolify

## Quick start (local)

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env` from the template and fill in `DATABASE_URL` and `MINIMAX_API_KEY`:

   ```bash
   cp .env.example .env
   ```

   ```dotenv
   DATABASE_URL=postgresql://singuage:password@localhost:5432/singuage
   MINIMAX_API_KEY=your_minimax_api_key_here
   SESSION_SECRET=replace-with-a-random-32-character-string
   PUBLIC_APP_URL=http://localhost:5173
   ```

3. Create the schema and seed the demo account (both are idempotent):

   ```bash
   npm run db:prepare
   ```

4. Start the dev server:

   ```bash
   npm run dev
   ```

5. Open <http://localhost:5173> and sign in with the seeded account:

   - **Email:** `demo@singuage.app`
   - **Password:** `SinguageDemo123!`

   Override these with `SEED_USER_EMAIL`, `SEED_USER_PASSWORD`, and
   `SEED_USER_USERNAME`. Re-running the seed never changes an existing password.

## Environment variables

See [`env.example`](./env.example). The important ones:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL 16 connection string (Coolify provides this) |
| `MINIMAX_API_KEY` | MiniMax domestic token-plan key (default provider) |
| `AI_PROVIDER` | `minimax` (default), `doubao`, `deepseek`, `openai`, `anthropic`, `google`, `local`, `custom` |
| `SESSION_SECRET` | Random 32+ character secret |
| `PUBLIC_APP_URL` | Public URL; an `https://` value turns on `Secure` session cookies |
| `ORIGIN` | External origin for adapter-node CSRF checks behind a reverse proxy |
| `SEED_USER_*` | Demo account credentials created on first start |

All secrets are read at **runtime** through `$env/dynamic/private`, so the same
build works in every environment.

## Database

The runtime bootstrap is plain idempotent SQL — no `drizzle-kit` needed in production.

```bash
npm run db:init   # CREATE TABLE IF NOT EXISTS for all 8 tables + password_hash
npm run db:seed   # insert the demo user if missing (never overwrites a password)
npm run db:prepare # db:init && db:seed
```

The tables are `users`, `sessions`, `lyrics`, `learning_progress`,
`user_preferences`, `analyzed_lyrics`, `word_grammar_analysis`, and `recordings`.

For schema evolution during development:

```bash
npm run db:generate   # generate a migration from schema.ts
npm run db:migrate    # apply migrations
npm run db:studio     # open Drizzle Studio
```

## Authentication

Native email/username/password auth:

- `POST /api/auth/register` — `{ email, username, password }` → `201` + session cookie
- `POST /api/auth/login` — `{ email, password }` → `200` + session cookie
- `POST /api/auth/logout` — invalidates the session and clears the cookie
- `GET /api/auth/me` — `200 { user }` (or `null`)

Passwords are stored as `scrypt$<salt>$<hash>` and compared in constant time.
Sessions live in PostgreSQL, survive restarts, and use an HttpOnly `SameSite=lax`
cookie (`Secure` when `PUBLIC_APP_URL` is HTTPS).

Existing Supabase-era users have no local password and must be re-registered or
have their password reset by an operator.

## AI providers

MiniMax is the default. Every provider is OpenAI-compatible and configured through
environment variables:

```dotenv
AI_PROVIDER=minimax
MINIMAX_API_KEY=...
MINIMAX_BASE_URL=https://api.minimaxi.com/v1
MINIMAX_MODEL=MiniMax-M3.1-Flash
MINIMAX_MODEL_DETECTION=MiniMax-M3.1-Flash
```

MiniMax reasoning output (`<think>...</think>` blocks and ```` ```json ```` fences) is
stripped and repaired before JSON parsing, and temperatures are clamped to
`(0.0, 1.0]`.

## Docker / Coolify

Build and run locally with Compose (secrets come from your shell or `.env`, never
from the committed YAML):

```bash
docker build -t singuage .
docker compose up -d
curl -fsS http://localhost:3000/api/health
```

The container entrypoint runs `db-init` then `db-seed` before `node build/index.js`.
`GET /api/health` performs a real `SELECT 1` and returns `503` when PostgreSQL is
unreachable.

On Coolify, supply only:

- `DATABASE_URL` (from a PostgreSQL 16 resource)
- `MINIMAX_API_KEY`
- `SESSION_SECRET`
- `PUBLIC_APP_URL` (and `ORIGIN` if the proxy rewrites the host)

`PROTOCOL_HEADER=x-forwarded-proto` and `HOST_HEADER=x-forwarded-host` are already
set in the image so `event.url` sees the external HTTPS host.

## Checks

```bash
npm run check        # svelte-check
npx vitest run       # unit tests
npm run build        # adapter-node build, works without a .env file
```

## Project layout

```
src/
  hooks.server.ts            # Lucia session validation
  lib/server/auth/password.js # scrypt hash + verify (shared with scripts)
  lib/server/database/       # Drizzle schema + runtime connection
  lib/server/services/       # AI, auth, recording, grammar services
  routes/api/auth/           # register / login / logout / me
  routes/api/health/         # SELECT 1 healthcheck
scripts/
  db-init.js                 # idempotent schema bootstrap
  db-seed.js                 # idempotent demo account
Dockerfile
docker-compose.yml
```

## License

Private project.
