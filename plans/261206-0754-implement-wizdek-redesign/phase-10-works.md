# Phase 10: Works (OMS management)

## Context

- Board: Works.
- Code: `apps/app/app/works/oms-management/_module/components/*` (management app, diagnostics, workflow logs and run detail, site config, cron, tools, settings, connection editor), the route page, and the shell's Works list (`apps/app/app/shell/use-sidebar-sections.ts`).
- The module stays isolated (`check:oms-isolation`): it imports only its own files and `@repo/design-system`, so it gets its own copies of small helpers instead of importing app ones.

## Requirements

1. Header: "Works / OMS management / [connection]", the connection picked from a list with its database and environment, and "Add connection"; on the right the revision, connection settings and refresh.
2. Title "OMS management", the description and the environment pill; a button tab group with Overview, Debug logs, Site config, Tools and Settings.
3. Overview: three cards (OMS API, Database, Write access) and the recent failed workflows table, which opens a run in Debug logs.
4. Debug logs: the filter card (search, status, module, feature, shop/actor/dates, Clear, Search, Auto-refresh 10s) and the runs/detail card (run list with paging; detail header, metrics grid, failure note, run context, logs with level tabs, payloads, load more).
5. Site config: Maintenance mode with the before/after review, and Cron jobs with their switches.
6. Tools: store credentials reveal, fraud review preview and confirm, original import file download.
7. Settings: write access, OMS data key, object storage view and edit.
8. Sidebar: the Works list shows the OMS connections.

## Decisions

- Tools becomes its own tab, as on the board; the old `/settings/site-config/tools` and `/settings/site-config/cronjobs` links keep working (cron opens Site config).
- Kept from before, styled to the board: Shopify defaults and site timezone, custom apps, recent operations with restore, webhook signature, cron schedule editing and Run now, the connection editor and add-connection drawer, the session checks and the unsaved-changes guard.

## Result

- Header: breadcrumbs with a connection switcher (database, environment pill, Add connection); revision, connection settings and refresh on the right. Without `?profile=` the first enabled connection opens.
- Title, environment pill and a five-tab button group; the old cron and tools URLs open Site config and Tools.
- Overview: OMS API, Database and Write access cards and the recent failed workflows table, which opens the run in Debug logs.
- Debug logs: the filter card and the runs/detail card (status pills, metrics grid, failure note, run context, level tabs, payloads, load more).
- Site config: Maintenance mode, Cron jobs (with syntax help), General settings, Shopify custom apps and Recent operations as board cards.
- Tools: Store credentials (reveal with a 15 s countdown, webhook signature replace kept), Review fraud risk and Retrieve original import file in a two-column grid, with the Allow writes note.
- Settings: Write access as a switch with the production note, OMS data key (Stored / Replace), Object storage view rows and edit form with path-style switch and credential removal.
- Sidebar: the Works tab lists OMS connections (API dot, Prod/Stg) and refreshes when the module changes them.
- One connection drawer for add and edit (the edit dialog is gone), following the Database drawer: compact environment cards (Production, Staging, Other), then a bordered Database box and a bordered OMS API box. Each box has its own Check button, and its latest result shows beside its title; parts are also checked when their field is left. The footer only saves. Server: `test-url` / `save-url` for a new connection and `test-edit` / `save-edit` for a saved one (a blank URL keeps the saved database, a blank token keeps the token for the same API URL), `Profiles.test` checks the database first and the API against it without saving, and checks get their own rate-limit allowance. Disable (two-click) and Reset/Apply server preset (two-click) sit at the foot of the edit drawer. `?new=1` opens the add drawer.
- Shared `choiceCard` style (design system) for picked cards, so a picked card keeps its picked look on hover; used by the connection, store, function, metafield-copy and app-token pickers.
- Sidebar list groups show their count, swapped for an add button on hover or focus (always shown on touch): Stores, Flows, Functions, Connections and OMS connections, each only with the permission to add. Flows now open "New flow" from `?new=1` even while the page is open.
- Cards are labelled regions (`aria-labelledby` on the heading).
- Fixed on the way: a failed run without a module crashed the Overview table; a log line repeated its message when the error text was the same.

## Verification

- `pnpm check:ci`, `pnpm check-types`, `check:oms-isolation`: pass.
- `test:oms` 110, app unit tests 173: pass.
- `test:oms:e2e` 22: pass (specs updated for the switcher, Tools cards, Settings switch and labels).
- Harness screenshots of all five tabs at 1440px (light only; the harness has no theme).
