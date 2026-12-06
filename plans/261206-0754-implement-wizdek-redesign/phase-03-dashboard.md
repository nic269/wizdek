# Phase 3: Dashboard

## Context

- Board: Dashboard (regular view and the `firstRun` variant).
- Code: `apps/app/app/dashboard/{page,dashboard-view}.tsx`, `apps/app/app/lib/{attention,queries}.ts`, `apps/app/app/shell/use-sidebar-sections.ts`, `packages/api/src/routers/organization-overview.ts`.

## Requirements

1. Header "Home / Dashboard" with a "Connect a store" secondary button.
2. Greeting by time of day with the first name; the first run says "Welcome to Wizdek". The subline counts what needs the viewer.
3. First run: "Get Wizdek set up" checklist (organization, store, team, first query) with "n of 4 done" and a progress bar.
4. Regular view: four figures (stores, active flows, runs today, backups this week), "Needs attention" (stores to reconnect with an in-row Reconnect action, failed latest runs, unreachable database connections), "Start something" and "Recent runs" (flow and function runs merged).

## Backend added

- `GET /api/organizations/{organizationId}/overview?todaySince&weekSince` (`organizations.overview`): setup steps done, today's runs and failures, this week's completed backups and the latest one, and the five newest stand-alone function runs. Active members only; each part is null when the viewer lacks its read permission.
- Index `code_function_run (organization_id, created_at)` (migration `20261206041954_function_run_organization_index`).
- Integration tests: `packages/api/integration/organization-overview.integration.test.ts`.

## Result (2026-12-06)

- The dashboard page is a client view on the board's layout: 1120px column, 24px greeting, cards, rows and colors from the `wz-*` tokens.
- Reconnect runs the store health check with `useAction` ("Reconnecting…", "Reconnected" held 1.4s, then the row leaves). A failed check refreshes the row's reason and raises a toast with Retry.
- The "Needs attention" logic is shared with the sidebar Home list (`lib/attention.ts`); the sidebar now also lists unreachable database connections.
- The first run shows until all four setup steps are done.
- Parts the viewer can't read are left out: figures, quick starts (by create permission) and recent runs.
- Function runs have no store, so their Store cell shows "—". They link to `/functions/{id}?run={runId}`, which opens that run in the Output tab of the workbench.
- The setup copy says Wizdek ("Get Wizdek set up", "Wizdek is ready") to match the greeting; the board said Wizloft there (user decision).
- The old welcome artwork (`public/dashboard-welcome.{svg,png}`) is removed; the stores e2e spec now checks the setup checklist.
- Checked in the running app, dark and light: regular view, needs attention with a failing reconnect, and the first run.
- `pnpm check:ci`, `pnpm check-types`, app unit tests (145), API integration tests for the overview, and e2e `auth`, `drawers`, `stores` (11 passed, Chromium).
