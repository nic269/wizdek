# Architecture

Shopify Toolkit is a developer toolkit for teams that work across many Shopify stores. A developer in an organization connects stores, runs Admin GraphQL against them in a console, builds flows that run durably with a per-node, per-item trace, and writes functions: scripts that run in one-shot containers on a separate runner.

## System shape

The repository is a pnpm and Turborepo monorepo generated from the Wizloft boilerplate (`saas` profile, apps `app` and `api`). `boilerplate.receipt.json` records the generation source.

| Part | Role | Local port |
|------|------|-----------|
| `apps/app` | Next.js App Router UI | 3000 |
| `apps/api` | Hono server exposing contract-first oRPC routes and Better Auth | 3002 |
| `apps/api`, helper port | The functions' `wizdek` helper routes only (`/api/fn-runtime/*`) | `FUNCTIONS_RUNTIME_PORT`, 3004 |
| `apps/runner` | Runner agent: starts function containers on its host's Docker | 3003 locally, 8443 on the runner VM |
| Postgres 17 | Application data, and later the job queue | `POSTGRES_PORT` in `.env` |

The browser reaches the API same-origin through the rewrites in `apps/app/next.config.ts` (`/api/:path*`), so session cookies and origin checks apply to every API call.

Tenancy is the boilerplate's Organization model. Every product record belongs to an organization, and permissions come from the catalog in `packages/access-control`.

## Packages

Existing packages under `packages/` come from the boilerplate: `api` (contracts and routers), `auth`, `access-control`, `database` (Prisma schema and migrations), `jobs`, `storage`, `design-system`, and supporting packages. Import rules between them are declared in `boundaries.config.json` and enforced by `pnpm boundaries`.

`@repo/security` holds the AES-256-GCM `encryptSecret` and `decryptSecret` (`@repo/security/crypto`) used for every stored secret, keyed by `SHOPIFY_TOKEN_ENCRYPTION_KEY`. `@repo/storage` can write and read objects as streams (`putObjectStream`, `getObjectStream`) in addition to whole buffers, for files too large to hold in memory.

## App UI

Signed-in pages render inside `AppShellLayout` (`apps/app/app/app-shell-layout.tsx`), which renders the wizdek shell (`apps/app/app/shell/`): a 244px sidebar on a grey canvas with the organization switcher at the top, ⌘K search (the shadcn `Command` dialog), navigation grouped as Workspace and Organization with live indicators (stores needing attention, running flows), and the account menu at its foot. The sidebar collapses to a 60px rail and becomes a sheet below 820px. Each page sits in one white panel that scrolls on its own; `width="full"` gives the flow builder, the run trace and the console the whole panel. Without an organization the shell shows a create-organization state instead of the page. The shell component itself is `AppShell` in `@repo/design-system`. The visual language is wizdek's "Paper" direction (`docs/design/design_handoff_wizdek_redesign/`): the shadcn roles are set in `apps/app/app/theme.tweakcn.css`, and the tokens beyond them (sunken and faint greys, status, environment and flow-category colours, panel and menu radii, elevation) are in `packages/design-system/src/styles/wizdek-tokens.css`, mapped to Tailwind utilities such as `bg-sunken` and `rounded-panel` in `theme-contract.css`. The alternate "Console" direction is kept there as an unused `.theme-console` class.

The app is light-only: `layout.tsx` sets `defaultTheme="light"` with system detection off, and the palette has no dark values.

Shared building blocks live in `@repo/design-system`: `StatusBadge` (one mapping for every entity status; Unknown is the only solid badge), `EnvTag`, `IdentityChip`, `PageHeader`, `EmptyState`, `ErrorAlert` and `InlineAlert`, `ReadOnlyBanner`, `SkeletonRows`, `SecretInput` and `SegmentedControl`. Feedback uses Sonner toasts, drawers use `Sheet`, and confirmations use `AlertDialog`.

What a page offers follows the caller's permissions: `usePermissions()` (`apps/app/app/lib/permissions.ts`) reads `organizations.permissions` for the active organization, and every list screen has loading, empty, error and read-only states. The server stays the authority. Organization-wide lists that several screens share (stores, flows, organization runs, connections, backups, Shopify apps) are React Query hooks in `apps/app/app/lib/queries.ts`, so the shell, the dashboard and the list pages read one cache.

Settings, Members and Access (`apps/app/app/settings/`) share one header with underline tabs. Access shows roles with a permission grid grouped by resource (built-in roles read-only; custom roles are drafted and saved through `roles.create`), inline role assignments, and the audit log, whose filter passes several comma-separated prefixes in `actionPrefix`.

The auth pages and the invitation page use the split layout in `apps/app/app/(auth)/auth-split.tsx`. The invitation page reads `invitations.preview` (`POST /api/invitations/preview`), which takes the invite token and returns the organization, inviter, role, expiry and connected-store count; the token is the secret the link already carries, so no session is needed.

Controls use the shadcn components in `packages/design-system/src/components/ui` instead of native elements: `Select`, `Checkbox`, `Label`, `Field`, `Textarea`, `Combobox`, `Button`, `Input`, and the rest. `OptionSelect` (`apps/app/app/lib/option-select.tsx`) wraps `Select` for a plain list of value and label options. Add a missing component with `pnpm ui:gen <component>`.

The Members screen fetches 25 people at a time. Search uses the optional `search` parameter on the members endpoint and covers names and emails across the organization. Role updates and deletions from the drawer send `expectedUpdatedAt`. A stale version returns 409. Active invitations block role deletion. Older invitations keep the role name for display but cannot grant a deleted role.

Invitation acceptance checks the session and current email in the membership transaction. Email changes invalidate password reset links. A resend reserves delivery for up to ten minutes. The previously delivered link remains valid until a replacement succeeds or the original expires. A failed replacement returns `INVITATION_DELIVERY_FAILED`. Copy link rotates immediately. For a first invitation, manual sharing remains available even if mail delivery fails.

## Shopify package

`packages/shopify` (`@repo/shopify`) is server-only. It may import `@repo/database`, `@repo/logger` and `@repo/security`, and has no client-safe entry point.

| Entry point | Contents |
|-------------|----------|
| `@repo/shopify/keys` | Env contract: `SHOPIFY_TOKEN_ENCRYPTION_KEY`, `SHOPIFY_API_VERSION`, `SHOPIFY_ADMIN_BASE_URL_OVERRIDE` |
| `@repo/shopify/admin` | `executeAdminGraphql` returns Shopify's response body untouched, with cost and request id; `executeAdminGraphqlOrThrow` raises typed errors for programmatic callers |
| `@repo/shopify/graphql` | `classifyOperation` decides whether a document runs a query, mutation, subscription or introspection, without executing it |
| `@repo/shopify/oauth` | Callback HMAC and session-token validation, authorization-code and token-exchange adapters, refresh and client-credentials grants |
| `@repo/shopify/stores` | Organization-scoped store and app repository, access token resolver, per-store client, health check |
| `@repo/shopify/crypto` | Re-exports `encryptSecret` and `decryptSecret` from `@repo/security/crypto` |
| `@repo/shopify/testing` | In-process fake Shopify server for tests |

### Data model

`ShopifyApp` holds an app's client id and encrypted client secret per organization. `ShopifyStore` is one connected shop, unique per organization and shop domain, with a credential strategy (`STATIC_TOKEN`, `OAUTH`, `CLIENT_CREDENTIALS`) and a status (`PENDING`, `CONNECTED`, `RECONNECT_REQUIRED`, `DISCONNECTED`). `ShopifyToken` rows hold encrypted access and refresh tokens; the active token is the newest row that is neither rotated nor revoked. `ShopifyOAuthState` holds hashed, single-use install state.

### Security boundaries

- Shop domains must match `^[a-z0-9][a-z0-9-]*\.myshopify\.com$`. Every outbound URL is built from the validated domain in `shopOrigin`, which is the SSRF boundary for server-side Shopify requests.
- Access tokens, refresh tokens and client secrets are stored as `v1.<iv>.<tag>.<ciphertext>`. Only `resolveAccessToken` returns a decrypted token. Error classes carry the shop domain, status and request id, never a token.
- `SHOPIFY_ADMIN_BASE_URL_OVERRIDE` redirects every Shopify request to one origin so tests can use the fake server. Setting it with `NODE_ENV=production` fails at startup.
- `SHOPIFY_TOKEN_ENCRYPTION_KEY` must be backed up with the database. Losing or changing it makes every stored credential unreadable.

### Token lifecycle

`resolveAccessToken({ organizationId, storeId })` returns a usable token for a store, or fails with `StoreNotFoundError` when the store belongs to another organization.

| Strategy | Behaviour |
|----------|-----------|
| `STATIC_TOKEN` | Decrypts the pasted token. Its expiry is unknown and Wizdek cannot renew it. |
| `CLIENT_CREDENTIALS` | Reuses the stored token while it has more than 5 minutes left, otherwise requests a new one. These tokens last about 24 hours and cannot be refreshed. |
| `OAUTH` | Reuses a non-expiring token, or an expiring one with more than 5 minutes left; otherwise calls the refresh grant and stores the new access and refresh tokens. |

Renewal runs inside a transaction holding a Postgres advisory lock keyed on the store id, and re-reads the token after taking the lock. Shopify rotates the refresh token on every refresh, so this keeps concurrent callers from invalidating each other: the second caller finds the token the first one stored. The replaced row is marked `rotatedAt`.

The daily pg-boss job `shopify.token-maintenance` selects current OAuth pairs on connected stores with a refresh deadline within seven days. It rechecks the active token ID under the same lock, skips pairs already replaced, and retries transient failures independently of normal API traffic. See [Automatic renewal](./stores.md#automatic-renewal).

A store moves to `RECONNECT_REQUIRED` when Shopify answers a request with HTTP 401, or refuses a renewal. A successful health check moves it back to `CONNECTED` and refreshes its name, currency and granted scopes.

### Permissions

The catalog in `packages/access-control` adds `stores:read`, `stores:manage`, `graphql:query` and `graphql:mutate`. Members get the first, third and fourth; managing connections stays with Admin, Owner and custom roles. System roles are synced when an organization is created, so after changing the catalog or a preset run `pnpm db:sync-roles` to update existing organizations.

## Store connections

Routes live in `packages/api` (`contracts/shopify-apps.ts`, `contracts/shopify-stores.ts` and the matching routers). Organization-scoped routes sit under `/api/organizations/{organizationId}/shopify/...`; store-scoped routes sit under `/api/shopify/stores/{storeId}` and derive the organization from the store row, never from input. `requireStorePermission` in `routers/authz.ts` answers 404 for a store outside the caller's organizations and 403 for a member without the permission.

The connect services in `@repo/shopify/stores` verify credentials against Shopify first, then write the store, its token and an audit entry in one transaction. No API response carries a token or secret; apps report `hasClientSecret: true`.

Shopify Admin embeds the Next.js page at `/shopify/app`. Its proxy sends the launch parameters to `POST /api/shopify/app/status` without Wizdek cookies. The API verifies the session token against saved app credentials and returns only the matching shop, status and managed-install eligibility. The proxy uses this result for both the page and its frame policy. Only Shopify Admin and the verified shop can embed it. Unverified or ambiguous launches show a generic message.

The OAuth callback requires the signed-in user who started the install. The state row binds the app, store and user to pending name and environment choices. Successful verification applies these choices atomically with the token. An installation lock prevents a second workspace from exchanging a code for the same app and shop during approval.

1. `GET /api/shopify/oauth/callback` is a plain Hono route. It validates the `shop` parameter and redirects to `/stores/oauth/callback` on the configured app URL with the query unchanged. It changes no state.
2. The app page posts the query to `shopifyStores.completeOAuth`, which needs a session and `stores:manage`. It resolves the store from the single-use state (hashed at rest, valid 10 minutes, bound to the user who started the install), verifies the callback HMAC, exchanges the code and marks the store connected.

In the app, `app/lib/active-organization.tsx` provides the active organization to every toolkit page; the switcher sits at the top of the sidebar.

Stores and database connections carry an `environment` (`PROD`, `STAGING` or `DEV`, default `DEV`), chosen when connecting and changed with `shopifyStores.update` (audited as `shopify.store.environment_changed`) or the connection edit. Production targets get a red tag, a red band and a mutation confirmation in the console, and a red primary button in the run and backup dialogs. User-facing steps are in [Connecting Shopify stores](./stores.md).

Browser tests run against the in-process fake Shopify server: `playwright.config.ts` starts it and passes its URL to the API as `SHOPIFY_ADMIN_BASE_URL_OVERRIDE`. Playwright reuses servers that are already running, so a `pnpm dev` started by hand must get the same overrides, or store connections fail with "StoreHealthCheck failed: Not Found":

```bash
SHOPIFY_ADMIN_BASE_URL_OVERRIDE=http://127.0.0.1:3999 FUNCTIONS_RUNNER_URL=http://127.0.0.1:3998 FUNCTIONS_RUNNER_TOKEN=e2e-runner-token-at-least-32-characters pnpm dev
```

Playwright then starts the fake Shopify server (port 3999) and the fake runner (port 3998) itself. Set `PLAYWRIGHT_REUSE_SERVER=false` to have it start every server.

## GraphQL console

`shopifyGraphql.execute` (`POST /api/shopify/stores/{storeId}/graphql`) is a proxy: it authorizes the caller, forwards the document with the store's own token, and returns Shopify's body untouched together with status, cost and error counts. The orchestration lives in `executeGraphqlForUser` in `@repo/shopify/graphql`, so the router stays thin:

```text
session -> requireStorePermission(store, "graphql", "query")
classifyOperation(query, operationName)
  parse error            -> GraphQL-shaped error body, nothing forwarded
  subscription/ambiguous -> 422
  mutation               -> requires "graphql:mutate"
store client request (25-second timeout)
unless introspection -> AuditLog shopify.graphql.query | shopify.graphql.mutation
```

`shopifyGraphql.versions` lists the store's `publicApiVersions`. `savedQueries.*` stores shared queries in `SavedGraphqlQuery`, unique by name per organization. `requireAppOrigin` in `packages/api/src/origin-check.ts` guards writes under `/api/shopify/*`.

The page lives in `apps/app/app/graphql/`. `graphql-console.tsx` renders GraphiQL with the history, Explorer and saved-queries plugins and is loaded with `ssr: false`. `use-console-fetcher.ts` builds the fetcher; its identity changes only with the store or API version, which is what makes GraphiQL reload the schema without resetting tabs. `console-storage.ts` namespaces GraphiQL's browser storage by user and organization. GraphiQL's stylesheet is imported only by the console module, and the console's own rules are scoped to its container.

User-facing behaviour, permissions, audit contents and limits are in [GraphQL console](./graphql-console.md).

## Database diagnostics and maintenance

Back up PostgreSQL before deploying migrations. The workspace integrity migration stops if a membership or invitation refers to a role in another organization. Review the reported IDs and correct their ownership before retrying. Run migrations before starting the updated API.

Prisma emits `database.slow_query` at `DATABASE_SLOW_MS` (default 500 ms), with operation, known model, pool counters and a process-wide event loop delay sample. It omits SQL and values. `DATABASE_POOL_MAX` optionally limits each Prisma pool, independently of pg-boss and OMS. The worker logs `jobs.slow_query` for slow supervision queries and OMS logs `oms.slow_lease` for acquisition or hold times of at least 500 ms. A lease may include several queries.

Organization maintenance deletes at most 500 rate-limit windows older than one day per run and skips locked rows. It shares the existing hourly job and startup maintenance.

## Background jobs

`@repo/jobs` defines `JobQueueProvider` with two implementations. The local provider keeps jobs in memory and is the default for tests. The pg-boss provider (`@repo/jobs/pg-boss`) stores jobs in Postgres so queued and running work survives a restart; `JOBS_PROVIDER=pgboss` selects it, and production refuses to start without it.

A job definition can ask to run one job at a time per `concurrencyKey` (`serialPerKey`), declare a heartbeat so a dead worker's job is delivered again, and set retries and a timeout. Jobs can be enqueued with an idempotency key inside a scope key, a start delay, or on a cron schedule. Handlers receive `{ runId, signal }`; the signal aborts when the provider stops.

`packages/api/src/jobs.ts` owns the process-wide provider (`getJobProvider`) and the list of registered jobs (`registerJobs`). `apps/api/src/index.ts` starts the provider before serving and stops it on `SIGTERM` and `SIGINT`, which aborts running handlers and waits for them. Set `JOBS_WORKER_ENABLED=false` on a process that should enqueue jobs but not run them.

Idle workers check flow runs every 2 seconds, database backups every 5 seconds, flow and function schedules every 10 seconds, and both maintenance queues every 60 seconds. These intervals affect pickup latency, leaving cron expressions, retries and concurrency unchanged. A provider-wide polling interval overrides the job setting for integration tests.

pg-boss keeps its tables in its own `pgboss` schema, outside Prisma's migrations. `prisma migrate reset` leaves it in place; drop the schema explicitly for a clean local queue. [Decision 0004](./decisions/0004-durable-jobs-on-pg-boss.md) records the mapping, what was tested, and the behaviours worth knowing.

Background Shopify requests use `requestWithRetry` on the store client (`packages/shopify/src/admin/throttle.ts`). It remembers the cost bucket each store last reported and holds a request until the bucket, refilling at its restore rate, can cover the expected cost. A `THROTTLED` answer is waited out and retried, since that request was not executed. Network failures and 5xx answers are retried up to three times with backoff, unless the caller passes `retryUncertain: false` for a mutation that is not safe to repeat. Bucket state is per process; contention from another process is absorbed by the `THROTTLED` path.

## Flow engine

`packages/flows` (`@repo/flows`) holds the flow format, the node registry, the executor and the services behind the flows API. `@repo/flows/definition` is the client-safe part: schemas, validation, templates, conditions and the built-in node specs. The server entry adds behaviour and persistence.

### Definitions are data

A flow version stores `{ schemaVersion: 1, nodes, edges }` as JSON. A node has an id, a type, a name, a canvas position and a `config`; an edge leaves one of its source node's output handles. Nothing in a definition is executable. Templates such as `{{ $json.Total }}` or `{{ $json["Order Name"] }}` look up paths in the item (`$json`), the run's inputs (`$trigger`) and the run (`$run`); they cannot call anything and cannot reach `__proto__`, `constructor` or `prototype`.

Versions are immutable and numbered per flow. Saving takes the version the editor loaded (`baseVersion`) and is refused with 409 when someone else saved in between. A draft may be saved with validation issues; a run needs a valid flow and references the exact version it executed.

`validateFlowDefinition` is a pure function over a definition and the available node specs, so the canvas and the server apply the same rules: exactly one trigger, no cycles, every node reachable from the trigger, config valid against the node's schema, edges attached to existing nodes and output handles.

### Nodes

A node type is a spec (type, category, label, config schema, outputs, `mode`, `idempotent`, `concurrency`) plus an `execute` function, joined with `defineNode`. The spec lives in `src/definition/specs/` and is shared with the browser; the behaviour lives in `src/nodes/`. A node type is added by writing those two files and listing it in `src/nodes/index.ts`. The executor knows nothing about specific node types.

`execute({ item, config, ctx })` returns `{ outputs: [{ handle, json }] }`. `ctx` offers the run and store, `shopify.request` (token resolved, throttle-aware), `storage.readAsset`, `resolve` for templates, persisted `stepState`, a logger and the abort signal. Outputs can also be a function of the config (`logic.switch`), and `mode` can be `batch` (`shopify.bulkMutation`).

Built-in nodes: triggers `trigger.manual`, `trigger.webhook`, `trigger.schedule`; data `data.parseCsv`, `data.setFields`; logic `logic.if`, `logic.filter`, `logic.switch`; actions `shopify.findOrder`, `shopify.addTags`, `shopify.graphql`, `shopify.bulkMutation`.

### The item model

Every node receives and emits items. A `FlowRunItem` row is one input item waiting at one node. When a node finishes an item, one transaction marks that row done and inserts the emitted items as `PENDING` rows of each connected node. That row is at once the checkpoint, the per-item trace and the hand-off between nodes.

Item keys are deterministic, which is what makes the insert safe to repeat: the trigger's item is `0`; a node that turns one item into many appends `.<index>`; a one-to-one node keeps the key. A node with several incoming edges also gets the source node in the key, so items arriving by different paths do not collide.

### Running

A run executes in one store, chosen when it starts. One `flow-run` job per run is queued with the store as its concurrency key, so runs for one store go one at a time and runs for different stores go in parallel.

```text
load run and version -> order the nodes from the trigger
for each node:
  skip it if its step already finished
  no items arrived -> step SKIPPED
  loop over PENDING items, `concurrency` at a time:
    node not idempotent: mark the item IN_PROGRESS before the call
    execute -> checkpoint (item SUCCEEDED + next nodes' PENDING rows)
    item error -> item FAILED with its message; the others continue
    between batches: stop if cancel was requested or the process is stopping
  step SUCCEEDED
finish: SUCCEEDED, or PARTIALLY_FAILED when any item is FAILED or UNKNOWN
```

| Outcome | When |
|---------|------|
| Item `FAILED` | Something was wrong with that item: an unknown order, a value that is not a number, `userErrors` from Shopify |
| Run `FAILED` | The node cannot work at all: the store rejected its credentials, or the config is invalid at run time. Remaining items stay `PENDING`. |
| Run `CANCELED` | Cancel was requested. The item in progress finishes; the rest stay `PENDING`. |
| Run interrupted | The process is stopping. The run stays `RUNNING` and the job is delivered again. |

### At-least-once, and what is never repeated

Resuming a run carries on from the first item without a checkpoint. An item whose checkpoint was written is never executed again.

A Shopify call can succeed just before a crash, before its checkpoint is written. What happens next depends on the node:

- An **idempotent** node (`shopify.addTags`, lookups) simply runs the item again. Adding a tag that is already there changes nothing.
- A node that is **not idempotent** marks the item `IN_PROGRESS` before the call. An item found in that state on resume is recorded as `UNKNOWN` and is not retried, because its effect may or may not have been applied. The same applies when such a call fails in transit. Someone has to check the store.

Limits: 100 nodes per flow, 100,000 items per run, 1 MB per item, 10 MB per uploaded file.

### API

`contracts/flows.ts` and `routers/flows.ts` expose flows under `/api/organizations/{organizationId}/flows` and `/api/flows/{flowId}`, and runs under `/api/flow-runs/{runId}`. Reading needs `flows:read`, authoring `flows:manage`, starting and canceling runs `flows:run`. Members can read and run; authoring stays with Admin, Owner and custom roles. `flows:run` lets a person change store data through any action node with the full scopes of the store's token, so grant it accordingly.

`files.upload` accepts one CSV file per request as multipart form data, up to 10 MB, for use as a run input. The store and any uploaded file must belong to the flow's organization. Writes to the flow, run and upload routes pass the same origin check as `/api/shopify/*`.

Each run gets a `number` per flow (shown as "Run #128"), assigned under an advisory lock when the run is created. `flows.versions` lists a flow's saved versions, and `flows.runs.listForOrganization` (`GET /api/organizations/{organizationId}/flow-runs`) lists recent runs across flows with per-status item counts, for the dashboard.

The flow services record what people do in the audit log, in the same transaction as the change: `flow.created`, `flow.updated`, `flow.archived`, `flow.restored`, `flow.version_saved`, `flow.run.started`, `flow.run.canceled`, `flow.activated` and `flow.deactivated` (`packages/flows/src/services/audit.ts`). Runs started by triggers are not recorded.

Run items hold business data from CSV files and stores. They are organization-scoped and readable with `flows:read`. They are kept indefinitely for now; a retention policy is needed before the product is opened beyond internal use.

### Flow builder

The builder at `/flows/[flowId]` edits the same definition the engine runs. `flow-definition-mapping.ts` translates between a definition and the canvas nodes and edges of `@xyflow/react`; applying it in both directions changes nothing, so "unsaved" simply means the canvas no longer matches the saved definition. `use-flow-editor.ts` holds that state and the save, which sends `baseVersion` and opens a dialog on a 409 while keeping the local edits.

Validation in the browser calls the same `validateFlowDefinition` the server uses, with the built-in specs from `@repo/flows/definition`, so issues appear as the flow is edited. The server stays the authority on save and run. `connection-rules.ts` refuses, while a connection is being made, anything that would form a loop, connect a step to itself or lead into a trigger.

Each built-in node has a form under `config-forms/`. Any other node type gets `generic-form.tsx`, which builds a form from the JSON Schema that `flows.nodeTypes` returns: text, number, yes/no, choice and text-list fields get a control, and anything else is edited as JSON. A new node type is therefore configurable without UI work.

The page shell reads the caller's `flows:manage` permission on the server and passes it down. Without it the canvas is read-only: no palette, no save, inputs disabled. That is a convenience; `flows.saveVersion` enforces the permission.

### Runs and trace

`run-dialog.tsx` starts a run from the builder: it uploads any file input through `files.upload`, then calls `flows.runs.start` with the returned id. The run page (`runs/[runId]/run-trace.tsx`) renders the definition of the run's own version on the same canvas and node component as the builder, read-only, with per-node status and counts supplied through `RunOverlayContext`. Edge labels come from `emitted`, the number of items each node sent out of each output handle, which `flows.runs.get` computes with grouped queries. `use-run-polling.ts` refetches every two seconds while the run is queued or running and stops once it is final. Items are paged on the server, 50 at a time.

`apps/api/integration/flow-run-resume.integration.test.ts` runs the built API as its own process, kills it with `SIGKILL` part-way through a 300-row run, starts it again, and checks that the run finishes with every order tagged exactly once.

User-facing behaviour is in [Flows](./flows.md).

### Triggers and activation

A flow with a `trigger.webhook` or `trigger.schedule` node runs once it is activated for a store. `FlowActivation` (unique per flow and store) records the version it was activated with, its status and, for webhooks, the subscription id. `services/activations.ts` creates the webhook subscription or the schedule on activation and removes it on deactivation; both are safe to repeat. When Shopify or the scheduler refuses, the activation is kept as `FAILED` with the reason.

Webhooks arrive at `POST /api/webhooks/shopify/:activationId`, a plain Hono route with no session (`packages/api/src/shopify-webhook-route.ts`). The signature is the authentication:

```text
read the body as bytes (5 MB limit)
load the activation and its store                    -> 404 if unknown or not active
secret = app client secret | store webhook secret
verify X-Shopify-Hmac-Sha256 over the raw bytes      -> 401 on mismatch
shop domain and topic headers match the activation   -> 401 otherwise
insert WebhookEvent(externalId = activation + delivery id) -> duplicate: 200, stop
start a run with the parsed payload as the trigger item    -> 200
```

Refusals carry no body and write nothing. The activation id in the URL is not a secret and grants nothing without a valid signature. `SHOPIFY_WEBHOOK_BASE_URL` is the public origin Shopify delivers to; without it webhook activation is refused.

Schedules use the job provider's `schedule` with the activation id as the key. The `flow-schedule` job starts a run for an activation that is still active.

### Batch nodes and repeat-safety per configuration

A node's `mode` can be `batch`: `executeBatch` receives every pending item in one call and returns an outcome per item, and the node keeps what it needs to resume in `stepState`. `shopify.bulkMutation` works this way. It writes `submitting` before starting the bulk operation and `submitted` with the operation id after, so a restart can tell the three cases apart: never started, started and resumable, or impossible to tell (items become `UNKNOWN`).

`idempotent` can be a function of the config. `shopify.graphql` is repeatable for a query and not for a document that may mutate; the check is deliberately cautious and treats any use of the word `mutation` as a mutation.

## Database tools

`packages/database-tools` (`@repo/database-tools`) is server-only and may import `@repo/database`, `@repo/jobs`, `@repo/logger`, `@repo/security` and `@repo/storage`. The user guide is [Database tools](./database.md); [decision 0005](./decisions/0005-database-backups-with-native-dump-tools.md) records why it works this way.

- **Data model.** `DatabaseConnection` is one saved database per organization, unique by name, with the URL in `urlEncrypted` and host, port, database and user in clear for display. `DatabaseBackup` is one attempt with status `QUEUED`, `RUNNING`, `COMPLETED` or `FAILED`, the stored object's key, size and SHA-256, and the tool and server versions. A backup keeps a copy of its connection's name and outlives the connection (`onDelete: SetNull`).
- **Engines.** Each engine is a `DatabaseEngineAdapter` (`src/engines/types.ts`): URL schemes, `parseUrl`, `check`, `toolVersion`, `dump` and `verify`. `resolveAdapter` picks one by URL scheme. PostgreSQL is the only adapter.
- **Child processes.** `runTool` spawns without a shell, gives the child only the environment it is passed, keeps the last few kilobytes of output, redacts secrets from it, and stops the child when the signal aborts. The PostgreSQL adapter passes the connection in `PG*` variables, never as arguments.
- **The job.** `startBackup` records a `QUEUED` row and enqueues `database-backup` with only the backup id, one at a time per connection. `runBackup` checks versions, dumps to `DATABASE_BACKUP_TMP_DIR`, verifies, uploads with `putObjectStream` and records the result; any failure is recorded with a redacted reason and leaves nothing stored. The API marks backups that can no longer finish as failed at startup (`failInterruptedDatabaseBackups`).
- **SQL.** The [SQL editor](./database.md#browsing-data-and-running-sql) uses the saved connection and one extended-protocol statement per request. The API checks the connection version and query permissions before opening the connection. PostgreSQL enforces read-only transactions unless the caller has write access and confirms the target.
- **API.** Contracts are in `packages/api/src/contracts/databases.ts`; permissions are `databases:read`, `databases:manage`, `databases:backup`, `databases:query` and `databases:write`, checked against the organization of the connection or backup row. Downloads are served by a plain Hono route, `GET /api/databases/backups/:backupId/download`, which redirects to a 60-second signed URL when storage supports one and otherwise streams the file.
- **UI.** `apps/app/app/database` holds the connection list, with adding in a sheet (`/database/new` opens it) and backups of deleted connections listed under it, and a per-connection page whose server component checks permissions before rendering, like the flow builder. Backup progress is an indeterminate bar with elapsed time, because `pg_dump` reports no percentage.

## Functions

`packages/functions` (`@repo/functions`) is server-only and may import `@repo/database`, `@repo/jobs` and `@repo/security`; `@repo/functions/definition` (limits, parameter schemas, validation) is shared with the app. The user guide is [Functions](./functions.md); [decision 0006](./decisions/0006-functions-on-a-dedicated-runner-vm.md) records why it works this way.

- **Data model.** `CodeFunction` holds a function's settings, its parameter schema, package status, and the hash of its HTTP token; `CodeFunctionFile` its files. `CodeFunctionRun` is one run with status, params, output (capped), result, exit code, duration, call counts and, while it runs, the hash of its helper token. `CodeFunctionEnvVar` (value encrypted), `CodeFunctionSchedule` and `CodeFunctionGrant` (a store or database connection by alias) hang off the function.
- **Runner agent.** `apps/runner` is a Hono server with a bearer token: `POST /inspect` parses `main`'s signature (TypeScript parser, or Python `ast` in a container without network), `POST /runs` and `POST /deps` start a container and stream NDJSON events, `DELETE /runs/:runId` stops one, `GET /health` reports the runtime images. Images are built from `apps/runner/runtimes/{node,python}` and tagged by a hash of that folder's top-level files. Containers get the limits in decision 0006; admission keeps the sum of running memory limits under a budget and answers busy beyond it.
- **Execution.** `startRun` checks the packages, records a run and calls `executeRun`, which streams the agent's events into the row: output through `createStreamScrubber`, which replaces variable values and the helper token with `[redacted]` even when one is split across events. The API keeps each run's request open, so `abortAllRuns` cancels them on shutdown and `failInterruptedRuns` marks leftovers failed at startup. `FunctionRunner` (`src/runner/client.ts`) is the seam for another backend.
- **Triggers.** The public trigger is a Hono sub-app at `/api/fn` (`packages/api/src/function-trigger-route.ts`) outside the app-origin check, authorized only by the function's token. Schedules are pg-boss cron jobs registered in the same transaction as their row (`services/schedules.ts`).
- **Built-in helpers.** `createFunctionRuntimeApp()` (`packages/api/src/function-runtime-route.ts`) serves only `/api/fn-runtime/*`, on `FUNCTIONS_RUNTIME_PORT`. It authenticates the run token (`services/run-token.ts`), resolves the grant (`services/grants.ts`), and runs database calls through `DatabaseEngineAdapter.query` (parameterized, extended protocol, statement timeout, row and byte caps) or Shopify calls through `executeGraphqlForUser` with the function as actor. The SDKs are `apps/runner/runtimes/node/wizdek.mjs` and `apps/runner/runtimes/python/wizdek.py`, baked into the images; the editor's types for them are `WIZDEK_SDK_TYPES`. Runs get a helper token only while `FUNCTIONS_RUNTIME_URL` is set.
- **API.** Contracts are in `packages/api/src/contracts/functions.ts`; permissions are `functions:read`, `functions:manage` and `functions:run`, checked against the organization of the function, run, schedule or grant row. Granting also needs `databases:read`, or `stores:read` and `graphql:mutate`.
- **UI.** `apps/app/app/functions/[functionId]` is the workbench: a file tree, Monaco tabs (`monaco-setup.ts` shares workers with GraphiQL's environment), and a side panel with Test, Output, History, Triggers, Variables and Settings (which holds Connections).

## Local development

Follow the setup in the [root README](../README.md). If another project already holds port 5432, set `POSTGRES_PORT` and the port in `DATABASE_URL` to a free port in `.env`; `docker-compose.yml` reads `POSTGRES_PORT`.

To run functions locally, start the runner agent as described in the [root README](../README.md#functions).

`pnpm release:check` runs lint, type checks, tests, boundary checks and the build in one command.
