# Phase 8: Functions

## Context

- Boards: FunctionsList, Functions.
- Code: `apps/app/app/functions/*` (list, new function drawer, global variables drawer, variables editor), `apps/app/app/functions/[functionId]/*` (workbench, dock, file tree, editor tabs, side panel with Run/Output/History, settings drawer with General/Triggers/Variables), `packages/functions/src/services/{functions,env-vars}.ts`, `packages/api/src/{contracts,routers}/functions.ts`.

## Requirements

1. List: title and description, "New function", "Global variables" in the header, one row per function with name and description, runtime, last run (exit code and time) and who updated it, and the empty and error states.
2. New function drawer: name, runtime cards with their entry file, "Create and open".
3. Workbench: header with status, runtime and read-only chips, saved/unsaved state and Settings; file tree; editor tabs; dock with Run (elapsed time, result), Stop, Save, Format, and file tree and run panel toggles.
4. Side panel: Run (action and parameters), Output (status line, exit code, duration, Shopify and database calls, logs, return value) and History.
5. Settings drawer: General, Triggers (HTTP trigger and schedules with switches) and Variables (this function's and the global ones, with overrides marked).

## Result (2026-12-06)

- API: the list carries the last run's exit code and the updater's name; variables carry the name of who last set them. No migration was needed, the ids were already stored.
- Function names stay free-form (the backend rule); the board's lowercase-dash format is not enforced.
- Variables are secret or plain, chosen with a "Secret" switch (on by default) in the one "Add variable" form, not in separate sections (user decision, 2026-12-06). Both are stored encrypted. A secret is masked, write-only (Replace) and scrubbed from run output; a plain value is shown, edited in place and kept in run output. A plain variable can be made secret, but a secret can't be made plain. Existing variables became secrets (`secret` column, default true). There is no undo after a delete.
- Triggers and variables still save as soon as they change; only General has the footer Save.
- Kept from before, styled to the boards: the parameter form generated from main's signature, Connections, Use in Flows, Delete, the packages status, the file tree resizer and the "Run submitted" toast.
- Logs show the seconds since the run started beside each line, as on the board, with the exact time on hover (user decision, 2026-12-06). The server notes when each line begins as the output streams in and keeps the times in a new `outputLineTimes` column; the API returns them with each output tail, so the stored output text is unchanged. Runs recorded before this show no times.
- Function names stay free-form and function settings keep saving triggers and variables immediately (user decisions, 2026-12-06).
- A disabled dock icon dims only the icon, so its tooltip stays readable.

## Verification

- `pnpm check:ci`, `pnpm check-types`, app unit tests (167), api unit tests (72), functions integration tests (38), api integration tests (91).
- Full e2e suite (32 tests) against the fake Shopify, before the log times and plain variables were added; the functions spec now also adds a plain variable.
- Checked the list, new function drawer, workbench with Output and History, settings General/Triggers/Variables and the global variables drawer in dark, and the list and workbench in light, at 1440×900.
