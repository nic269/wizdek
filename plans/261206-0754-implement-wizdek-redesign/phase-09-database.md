# Phase 9: Database

## Context

- Board: Database.
- Code: `apps/app/app/database/*` (page view, connection section, backups table and dock, connection switcher, add/edit drawer), `packages/database-tools/src/{connections,engines}`, `packages/api/src/{contracts,routers}/databases.ts`.

## Requirements

1. Header: "Database / [connection]", the connection picked from a list showing each one's reachability and environment.
2. Title, description and "Add connection".
3. Connection: name, environment pill, Edit connection, "Back up now" with its Starting / Backing up / Backed up states; facts (host, database, server, reachability with latency); an alert with "Test again" when the database can't be reached.
4. Backups table: select all, started and who, status with its note, size, duration, download and an inline "Delete?"; the empty state.
5. Selection dock: count, clear, download, copy restore command, delete.
6. Add drawer: name, environment cards, connection URL, Require SSL, the production warning, Test connection without saving, and the testing / works / couldn't connect panels with a hint.

## Result (2026-12-07)

- API: `databaseConnections.test` tries a URL without saving it and answers the database, host, server version and latency. Create and update take `requireSsl`, which sets the URL's `sslmode` to `require` (keeping `verify-ca` / `verify-full`) or `disable`; an update with only a new choice rewrites the stored URL and checks it again. Every check records its latency in a new `lastCheckLatencyMs` column (null after a failed check); connections also answer `requiresSsl`.
- The drawer turns Require SSL off by itself for a URL with `sslmode=disable` or a database on this machine, until the switch is touched. The save button says "Test and save", or "Save connection" once the same URL and choice were tested.
- Edit connection opens the same drawer: the URL may stay blank to keep the saved one, Test connection then checks the saved one, and Delete connection sits at the bottom with an inline "Delete?".
- `/database` opens the first connection; `/database/new` opens the drawer over it; a connection that no longer exists goes back to `/database`.
- Back up now starts at once, as on the board, for every environment; the old confirm dialog is gone. While it runs the button shows the elapsed time instead of a percentage, because pg_dump reports no progress. (User decisions, 2026-12-07.)
- Downloads are plain browser downloads, so the row shows no download percentage: the link shows a short spinner with the file's size, then a tick, and the browser's own bar takes over (user decision, 2026-12-07). Deleting a backup removes its file, so there is no Undo; the dock's delete asks first (user decision, 2026-12-07).
- The connection URL is masked, with a show/hide button, because it carries the password (user decision, 2026-12-07).
- Toasts now sit at the top centre on every page, so they never cover a drawer's footer or a dock (user decision, 2026-12-07); the rule that lifted bottom toasts above drawer footers is gone.
- While a backup runs, the button's elapsed time counts every second, from the moment it was queued, as the table's does.
- Row actions show short tooltips ("Download", "Delete") lined up so the table's edge doesn't cut them off; the edit drawer's delete does the same. Function settings and a flow step's panel now say only "Delete" with the trash icon (user decision, 2026-12-07).
- The drawer fills its form only when it opens, so a background refresh of the connections doesn't wipe what's typed.
- Kept from before, styled to the board: backups of deleted connections, the read-only banner, the no-access state and the failure toast with Retry.

## Verification

- `pnpm check:ci`, `pnpm check-types`, app unit tests (173), database-tools unit (28) and integration (21) tests, api unit (72) and integration (92) tests, functions integration tests (38).
- Full e2e suite (32 tests); the database spec now tests the connection before saving, backs up without a confirm, uses the selection dock and deletes from the row and the edit drawer.
- Checked the empty state, drawer (failed and working test, production warning), running and finished backups, selection dock and its confirm, inline delete, unreachable alert, connection switcher and edit drawer in dark, and the page and drawer in light, at 1440×900.
