# Phase 6: GraphQL console

## Context

- Boards: GraphQL, GraphQLLight.
- Code: `apps/app/app/graphql/*`, `apps/app/app/shell/use-sidebar-sections.ts`, `wizdek-shell.tsx` and `app-shell-layout.tsx` (the user id reaches the sidebar), design-system `app-shell` (list item kind tag, flash, inline rename), `state` (`StateCard`), `icons`, fake Shopify cost debug fields.

## Requirements

1. Header: Shopify / GraphQL console; "Running against" with the store picker (connected stores, environment pill) and the API version select.
2. Left panel (288px): Explorer by default, Docs and History; toggled from the dock and remembered.
3. Editor: query tabs with Q/M kind tags and close buttons, a "New tab" button, the Variables pane (176px), and the floating dock: Run (with time or error count after a run, red "Run on PROD" for a production mutation), Prettify, Merge fragments, Copy query, Save query, Variables, Docs, Explorer, History.
4. Save popover above the dock; production mutations confirm in an alert popover above the dock.
5. Response pane (340px): Response and, with Detailed cost on, a Cost tab with Shopify's per-field costs; Copy response; status bar with HTTP, errors, cost, throttle, time and request id.
6. Sidebar: on `/graphql` the Shopify tab lists Saved queries ("Shared in {organization}", "Mine") with kind tag and age; Open, Rename and Delete (with Undo) for the author or anyone with `stores:manage`; the open tab's query is highlighted and a new save flashes.

## Result (2026-12-06)

- GraphiQL keeps only its provider and Monaco editors; the layout, Explorer, Docs and History are the console's own. History is stored per user and organization (30 runs plus favorites). `@graphiql/plugin-explorer` was removed.
- Saved queries moved from the GraphiQL plugin to the sidebar. A sidebar link opens `/graphql?saved=<id>`: the console switches to the tab that already holds that text, or opens it in a new tab, then drops the parameter.
- With no saved queries the sidebar says "Save a query to share it with {organization}." (user decision, 2026-12-06).
- Opening a saved query or a History run switches to the tab that already holds the same text, or opens a new tab (user decision, 2026-12-06).
- Saving shows a toast only when the sidebar is collapsed; with the sidebar open the new row is the confirmation. Run failures toast; GraphQL errors show on the Run button and in the response. The old "Query completed" toast is gone.
- A canceled production mutation is reported in the status bar of the tab it came from ("Not sent to Shopify").
- The locked and empty states use the board's `StateCard`.
- No API changes: saved queries, execution and versions use the existing routes.

## Verification

- `pnpm check:ci`, `pnpm check-types`, app unit tests (152, including the explorer's query rewriting), `@repo/shopify` unit tests (67).
- E2e `graphql-console.spec.ts` against the fake Shopify: Explorer tick rewrites the query, copy, run with status bar, a GraphQL error on the Run button, Detailed cost with the Cost tab, History favorite, Docs search, save into the sidebar (no toast), API version switch reloads the schema, reload restores the tab, open a saved query from the sidebar into a new tab, rename, delete with Undo, and the production mutation confirm. `stores`, `metafields`, `flow-run` and `drawers` specs still pass.
- Checked the console, save popover, saved sidebar row, Docs and the production confirm in dark, and the console in light, at 1440×900.
