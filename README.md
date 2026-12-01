# Shopify Toolkit

A developer toolkit for teams that work across many Shopify stores: connect stores per organization, explore and run Admin GraphQL in a console with an Explorer tree, build flows on a canvas that run durably with a per-node, per-item trace, and run Node.js or Python functions in one-shot containers.

See [docs](./docs/README.md) for the architecture and the accepted decisions.

## Apps

- `apps/app`: Next.js UI on port 3000
- `apps/api`: Hono and oRPC API on port 3002, and the functions' helper routes on port 3004
- `apps/runner`: the functions runner agent on port 3003

## Setup

Use Node.js 24 or newer and pnpm 11.23.0.

```bash
pnpm install
cp .env.example .env
docker compose up -d postgres
pnpm db:generate
pnpm db:migrate:deploy
pnpm db:seed
pnpm dev
```

Set random values of at least 32 characters for `BETTER_AUTH_SECRET` and `SHOPIFY_TOKEN_ENCRYPTION_KEY` in `.env`. If port 5432 is already in use, set `POSTGRES_PORT` and the port in `DATABASE_URL` to a free port before starting Postgres.

Database backups and their tests need the PostgreSQL client tools (`pg_dump`, `pg_restore`) version 17 or newer. On macOS run `brew install libpq` and set `POSTGRES_CLIENT_BIN_DIR=/opt/homebrew/opt/libpq/bin` in `.env`. See [Database tools](./docs/database.md#setting-up-the-client-tools).

## Functions

Functions need Docker and the runner agent. Generate one token and set it in `.env` as both `RUNNER_TOKEN` (the agent's) and `FUNCTIONS_RUNNER_TOKEN` (the API's), with `FUNCTIONS_RUNNER_URL=http://127.0.0.1:3003`:

```bash
openssl rand -hex 32
```

`pnpm dev` then starts the agent with the other apps; it builds the runtime images on first start. Without `FUNCTIONS_RUNNER_URL` the Functions page says functions are not enabled. For the `wizdek` helpers, also set `FUNCTIONS_RUNTIME_URL=http://host.docker.internal:3004`, the address at which a run's container reaches the API on this machine. See [Functions](./docs/functions.md).

Run `pnpm release:check` before release.

## Production authentication and API limits

Set `BETTER_AUTH_URL` to the public app URL followed by `/api/auth`. Register the Google callback on that host when social login is enabled. Generate `BETTER_AUTH_SECRET` with `openssl rand -base64 32` and store it in the deployment environment. The API refuses the example secret in production.

Run `pnpm db:migrate:deploy` before starting the updated API. Each authenticated user can create up to 10 organizations and send up to 30 invitations per hour. PostgreSQL shares the counters across API instances. On HTTP 429, use the returned `retryAfterSeconds` before retrying.

## Origin

Generated from the Wizloft `saas` profile. `boilerplate.receipt.json` records the selected profile, the initial generated-source digest, and best-effort source identity. It is passive origin metadata; builds and runtime behavior do not depend on it.
