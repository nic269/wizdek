# Phase 7: Flows

## Context

- Boards: Flows, FlowBuilder, FlowRuns.
- Code: `apps/app/app/flows/*` (list, builder, runs, run trace), `apps/app/app/lib/run-items.ts`, `packages/flows/src/services/{flows,runs,activations}.ts`, `packages/flows/src/engine/schedule-job.ts`, `packages/api/src/{contracts,routers}/flows.ts`.

## Requirements

1. Flows list: title, search and state filter, a row per flow with trigger, state (Active means activated on stores), last run and editor, and the empty and error states.
2. Builder: header with Editor/Runs tabs, version chip and activation button; dotted vertical canvas with 240×64 step cards; left "Add a step" palette; right step settings, validation and version history panels; dock with Add a step, Validation, Version history, Save and Run….
3. Run popover above the dock (store checkboxes, file or text input, production wording) and activation popover under the header.
4. Runs list: one row per run with status line, progress while running, store, start, who or what started it, duration and items.
5. Run trace: back link, "Run #N" with status chip, Stop run with a confirm, meta grid, summary bar with See errors, stop note, Steps card with Timeline and On canvas views, and the 400px Items aside with status tabs, step filter chip, item rows and Input/Output/Error detail.

## Result (2026-12-06)

- API: `flows.version` reads one saved version (used by Restore); run list items carry `triggerConfig` so the list can name a webhook topic; the flow list carries active-store counts, last-run counts and the editor's name. Archived flows are skipped by activations and schedules.
- Saving is blocked while the flow has validation problems, as on the board.
- Steps added from the palette are wired after the selected step and the rest of the flow moves down; the canvas runs top to bottom.
- Run is for manual triggers only and uses the last saved version; starting a run no longer navigates, the toast offers "Open run".
- The trigger step can still be deleted so its type can be changed.
- An edit conflict shows as a banner (Keep editing / Reload newer version), not a dialog.
- The trace keeps the existing Resume run action, the fetch progress line and file downloads, styled to the board.
- The trace counts items per step, so "items processed" adds every step's items (as before; user decision, 2026-12-06).
- Items are never named by a generated id: an item shows its order name, its first readable value or its CSV row, and the item a run starts with is "Run input" (user decision, 2026-12-06).
- The sidebar, the flows and the runs list refresh as soon as a trace sees its run finish, and as soon as a run starts, instead of waiting for the sidebar's 5-second poll (user decision, 2026-12-06).

## Verification

- `pnpm check:ci`, `pnpm check-types`, app unit tests (164, including step placement, run labels and step notes), flows integration tests (30).
- E2e `flows`, `flow-builder`, `flow-run`, `functions`, `drawers`, `stores` and `graphql-console` specs (21 tests) against the fake Shopify.
- Checked the list, builder (palette, step settings, validation, versions, run and activation popovers), runs list and trace (timeline, canvas, failed item) in dark, and the builder and trace in light, at 1440×900.
