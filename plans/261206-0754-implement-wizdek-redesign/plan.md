# Implement the Wizdek redesign in the app

Status: in progress (2026-12-06). Phases 1 (`bda2b6c`), 2 (`ee5550f`), 3 (`23f9502`), 4 (`369cbcb`), 5 (`ab9e683`), 6 (`21dd523`), 7 (`1416b24`) 8 (`53ba6a9`), 9 (`720f71f`) and 10 (`75fbab3`) done.

## Outcome

Every screen of the app matches its board on the Wizdek redesign canvas (https://claude.ai/artifact/M53gF8CBVxupuCWk6hyqBr): layout, sizes, colors, copy, states and interactions. Dark is the default theme; light comes from the same tokens.

## Constraints

- The canvas is the source of truth. When a board and the current app differ, the board wins, unless the board drops real behavior (then keep the behavior and lay it out in the board's style).
- Real data and real actions only. Board sample data (Evisu stores, Anh Nguyen) never ships.
- Colors come from tokens. The canvas palette is ported as-is as `--wz-*` tokens with the same names and values, so a board's `var(--wz-x)` maps to `var(--wz-x)` in code.
- Keep public contracts: API routes, query keys, permissions and the OMS module isolation (`check:oms-isolation`).
- Success toasts are used sparingly; failures always toast (see the Actions board). Toasts sit at the top centre (user decision, 2026-12-07).
- Each phase ends with lint, typecheck, unit tests and a check in the running app in dark and light.

## Backend gaps

When a board shows a feature the API does not have yet (for example a flow schedule such as "daily 02:00"), build the backend for it in that page's phase: schema, API route, permissions and tests. Never fake it in the UI. (User decision, 2026-12-06.)

## Phases

| # | Phase | Board(s) | Route(s) | Status |
|---|-------|----------|----------|--------|
| 1 | Tokens and shell | Tokens, all boards' sidebar, rail, flyout, org switcher, account menu with theme switcher, header | every signed-in page | done — [phase-01](phase-01-tokens-and-shell.md) |
| 2 | Shared primitives | Actions | button tab group with sliding thumb, dock, drawer, status pill, toasts, confirm | done — [phase-02](phase-02-shared-primitives.md) |
| 3 | Dashboard | Dashboard | `/dashboard` | done — [phase-03](phase-03-dashboard.md) |
| 4 | Stores | Main (Stores), StoresLight, ShopifyApps | `/stores`, `/stores/new`, `/stores/apps` | done — [phase-04](phase-04-stores.md) |
| 5 | Metafields | Metafields | `/shopify/metafields` | done — [phase-05](phase-05-metafields.md) |
| 6 | GraphQL console | GraphQL, GraphQLLight | `/graphql` (saved queries in the sidebar) | done `21dd523` — [phase-06](phase-06-graphql-console.md) |
| 7 | Flows | Flows, FlowBuilder, FlowRuns | `/flows`, `/flows/[id]`, `/flows/[id]/runs/*` | done `1416b24` — [phase-07](phase-07-flows.md) |
| 8 | Functions | FunctionsList, Functions | `/functions`, `/functions/[id]` | done `53ba6a9` — [phase-08](phase-08-functions.md) |
| 9 | Database | Database | `/database/*` | done `720f71f` — [phase-09](phase-09-database.md) |
| 10 | Works | Works | `/works/oms-management` (OMS connections in the sidebar) | done `75fbab3` — [phase-10](phase-10-works.md) |
| 11 | Organization | Organization | `/settings`, `/settings/members`, `/settings/access` | done — [phase-11](phase-11-organization.md) |
| 12 | Auth | Auth | `(auth)/*`, `/invite/[token]` | done — [phase-12](phase-12-auth.md) |
| 13 | Organization cleanup | — | deletion job | pending — when an organization is deleted, also delete its flow checkpoint files under `organizations/{id}/flow-checkpoints/` (needs a storage list or prefix delete, or tracking the files in the database). (User decision, 2026-12-07.) |

Phases 3–12 depend on 1 and 2 and are independent of each other.

## Acceptance criteria

- Side by side with its board, each page shows the same structure, spacing, type sizes, colors and copy, in dark and light.
- Every interaction on a board works with real data, or is listed as an API gap.
- `pnpm check:ci`, `pnpm check-types`, unit tests and the e2e suite pass.

## User decisions to keep

- Dark default; Dark / Light / System switcher in the account menu.
- White primary button (dark text); indigo only for focus, selection and progress.
- Icon-tab sidebar with contextual lists; 64px rail with flyouts and a pin; ⌘B remembered per user, never auto-collapsed.
- Dock only for contextual actions (bulk selection, editor toolbars), never navigation; no icon zoom.
- Drawers (Sheet with overlay) instead of new pages for create and edit flows.
- Section tabs are button tab groups with a sliding thumb; editor file tabs stay editor tabs.
- Tooltips stay dark in light mode.
- Build the backend for features the boards need instead of listing them as gaps.
- The e2e suite may point the dev server at the fake Shopify server.
- Dates use one format everywhere, whatever the browser locale: "7 Dec 2026", "7 Dec" when the year is clear, and a 24-hour time ("16:33"), in the viewer's time zone. App pages use the helpers in `apps/app/app/lib/format.ts`; the isolated OMS module uses `formatLogDate`. (User decision, 2026-12-07.)
- Database backup e2e/integration tests that need `pg_dump` are not run on this machine for now. (User decision, 2026-12-07.)
- Deleting a metafield definition lets the person choose, in the confirm, whether its stored values are deleted too.
- Every page sits in the shared `PageFrame` column (1180px) and opens with the shared `PageTitle`; the old `PageHeader` is deleted once the last page that uses it (settings, members, access, database, functions, OMS, store OAuth callback) is redesigned. (User decision, 2026-12-06.)
- Form controls come from the design system: `Input`, `SearchInput`, `OptionSelect` (shadcn Select), `Checkbox`, `RadioGroup`, `Switch`, `SegmentedControl`, `InputGroup`; never a native `<select>`, `<input>` or hand-drawn check box. Header store pickers use the shared `StorePicker`. (User decision, 2026-12-06.)
- A delete button says only "Delete", with the trash icon; the thing it deletes is in its section, row or confirm, never in the button. Tooltips stay short (the accessible name can say more, shown via `data-tip`), and a control in a table's last column or at a drawer's edge lines its tooltip up with its right edge (`wz-tip-end`) so nothing is cut off. (User decision, 2026-12-07.)
