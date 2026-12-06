# Phase 4: Stores

## Context

- Boards: Main (Stores), StoresLight, ShopifyApps.
- Code: `apps/app/app/stores/*`, `apps/app/app/stores/apps/shopify-apps-panel.tsx`, `packages/api/src/{contracts,routers}/shopify-stores.ts`, design-system `segmented-control`, `env-tag`, `copy-action`, `ui/{input,textarea}`, `styles/wizdek-ui.css`.

## Requirements

1. Stores page: title block with "Connect store", Stores | Shopify apps tabs, amber banner with "Reconnect all", search, view filters with counts, a checkbox table (store, environment, status, API version, activity, Reconnect and Edit) and the selection dock (Reconnect, Check health, Set API version, Export CSV, Disconnect).
2. Connect drawer: Admin API token, app credentials (several domains) or OAuth; environment; optional display name.
3. Edit drawer: name with "Use the Shopify name", domain, environment, API version, connection, health check, masked secrets with Copy and Replace, access scopes, inline delete.
4. Shopify apps page: table of apps with copyable client ID, token mode, scopes and store count, inline delete, register and edit drawer.

## Backend added

- `beginOAuth` and `connectStaticToken` take an optional `name`; the store keeps it as a custom name (`nameCustomized`) through later health checks.
- Integration test: "keeps a display name chosen on connect" in `packages/api/integration/shopify-stores.integration.test.ts`.

## Result (2026-12-06)

- `/stores/new` redirects to `/stores?connect=<method>&shop=&environment=&app=`, which opens the connect drawer; old links keep working. The open store is `?store=<id>`.
- Reconnect: stores connected through an app reconnect in place (app credentials get a new token; OAuth goes to Shopify). Stores with a pasted token open the connect drawer filled with their domain, environment and method.
- "Reconnect all" and the dock's Reconnect reconnect app-credential stores and check the rest again; failures name each store in one toast.
- Set API version lists the versions of the first connected selected store, newest first, and updates each store. Shopify returns versions oldest first, so pickers sort them and mark the newest supported dated release as latest.
- Disconnect from the dock asks above it, in red when production stores are included. Delete is in the edit drawer only.
- The store domain stays editable for stores with a pasted token, as the API allows; other stores show it read-only with the board's hint.
- Shopify apps: an app with connected stores can't be deleted (the API refuses), so its Delete is disabled with the reason, and the note under the table says so instead of the board's "leaves its connected stores unaffected". There is no Undo, since a delete is permanent. Scopes and install link fields stay in the drawer.
- The board's "Wizdek checks the credentials with Shopify before saving" isn't true for apps: registering doesn't call Shopify. The drawer says Shopify checks them when a store connects.
- The Development filter shows only when the organization has development stores.

## Decisions confirmed by the user (2026-12-06)

- Registering an app only saves its details and never calls Shopify; the app may not be installed on any store yet. No credential check at save.
- An app with connected stores stays undeletable, with the reason shown.
- The connect drawer keeps Production as its default environment; whoever connects a store picks the environment on purpose.
- The domain of a store with a pasted token stays editable.

## Verification

- `pnpm check:ci`, `pnpm check-types`, app unit tests (145), stores and store-settings API integration tests (30).
- Checked in the running app: the `/stores/new` redirect into the connect drawer, the Shopify apps empty state and the register drawer's validation.
- E2e passes: `stores.spec.ts` (5 tests, also 3 repeats in a row), `flow-run.spec.ts` and `graphql-console.spec.ts`, against the fake Shopify.
- The e2e found that the failure toast covered the drawer's Save button (both sit bottom right). While a right drawer with a footer is open, toasts now sit above the footer (`wizdek-ui.css`).
- Checked the stores table, dock and edit drawer with real rows in dark and light. The drawer's environment tabs use 10px padding so the API version select shows "· latest" in full next to three environments (the board has two).
- "Needs attention" also counts connected pasted-token stores without a webhook secret (unchanged rule); the table row itself shows Connected, and the drawer marks the secret Missing.
