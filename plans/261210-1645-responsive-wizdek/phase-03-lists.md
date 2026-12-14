# Phase 3 — Lists and tables

Status: done 2026-12-10, committed in e377fb0.

Boards: PhoneStores, PhoneMetafields, PhoneDatabase, PhoneFlows, PhoneFlowRuns, PhoneFunctions, PhoneHome, TabletStores.

## What changed

- Design system:
  - `use-viewport` hook (client module): `TABLET`, `TABLET_WIDE`, `DESKTOP`, `useMinWidth`, `usePhone`. The shell uses it too.
  - `CardList` (a labelled section holding a list), `ListCard`, `CardChevron`, `CardCheck` (a 40px touch area around the checkbox) and `SelectModeButton` ("Select", then "Select all").
- Phone cards (under 640px), each keeping its row's `data-testid`:
  - Stores: name, environment and "New" tags; domain; status · API version · activity; chevron to edit. Reconnect sits full width under a store that needs it.
  - Shopify apps: name and token chip; client ID with copy; stores · scopes; Edit and Delete.
  - Metafield definitions: name and List pill; key; type · values; chevron to edit.
  - Database backups: under a "Backups" heading, status dot, when and size, who and how long, note, then the row actions.
  - Flows: icon and name, then status and last run, then who and when; the more-actions menu for managers, a chevron otherwise.
  - Functions: name, description, runtime and last run, chevron.
  - Flow runs: number and trigger; status line and progress; store, start, who, duration and items as one wrapped line.
  - Home recent runs: dot, name, kind · status · store, when, chevron.
- Select mode on phones (stores, metafields, database backups): "Select" beside the search shows a checkbox on every card and turns into "Select all"; the dock's X clears the selection and leaves select mode. The button shows only when the list has rows. Backup cards show their checkbox in place of download and delete while selecting.
- Tablet (640–1279px), fewer columns:
  - Stores: API version and activity move under the domain.
  - Shopify apps: no scopes column.
  - Metafields: the values count joins the type ("Single line text · 3 values").
  - Backups: duration moves under the size.
  - Functions and flows: no "Updated" column.
  - Flow runs: no "Started by" or duration.
  - Home recent runs: no kind or duration.
- Hover-only controls stay visible without hover (`@media (hover: none)`): GraphQL query tab close, Functions editor tab close, file tree row menu.
- Flows toolbar: the filter takes the full width on phones with the archive hint under it.

## Decisions

- Backups get select mode like Stores, though the board has none. Decided by the user.
- Metafield cards have no per-row delete. The edit drawer has Delete (on every width): it asks in the footer whether to keep the values, the same question as the desktop row. Decided by the user.
- Works lists (OMS) move to the Works page in the next phase, so the module's own components change together.

## Tests

- Mobile e2e: `startSelecting` and `selectAllRows` helpers in `tests/e2e/support/user-flows.ts` press "Select" first on phones. The metafields walk-through stays desktop only: it uses the table's row actions. A phone-only test creates a definition, seeds values, and deletes it from the card's edit drawer (Keep first, then Delete with values).

## Validation

- Lint, types, design-system tests (24) and app tests (180) pass.
- Full e2e: 58 passed, 17 skipped, 1 failed (mobile flows: an empty phone list had no "Flows" region). Empty phone lists now sit inside their labelled section (flows, backups, definitions); flows, database and stores specs then pass on both projects (18 passed, 2 skipped).
- After backups select mode and the drawer delete: lint, types and app tests pass; full e2e 60 passed, 18 skipped, 0 failed (the new phone metafields test included).
- Browser at 390px (fake Shopify store): store card, select mode with dock, flow card, function card, metafield card; 834px stores and flows with fewer columns and no sideways scroll; 1440px unchanged.
