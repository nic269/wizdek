# Make Wizdek responsive on phone and tablet

Status: done 2026-12-16. Phase 1 started 2026-12-10.

## Outcome

Every signed-in page works by touch on a phone and a tablet, laid out as on the responsive canvas (https://claude.ai/artifact/QPVCmyGGZaqcTP2Mnkb5wH). Desktop (1280px and up) stays as it is today.

## Breakpoints

| Width | Name | Navigation |
|-------|------|------------|
| < 640 | Phone | Top bar (organization tile, search), bottom tab bar with Home, Shopify, Automation, Data, Works. Organization pages, the organization switcher and the account live in one bottom sheet behind the tile. The page title is a picker for the section's pages. |
| 640–1023 | Tablet portrait | 72px rail with a label under each icon; a section opens its flyout. ⌘B, the header toggle or the flyout pin opens the full sidebar over the page. |
| 1024–1279 | Tablet landscape | Same rail; the opened sidebar pushes the page. |
| ≥ 1280 | Desktop | Unchanged: 248px sidebar or 64px rail with flyouts, ⌘B remembered per user. |

## Constraints

- The canvas is the source of truth for phone and tablet; the desktop redesign rules still hold (white primary, dock only for contextual actions, drawers instead of pages, tokens only).
- Compact touch scale below 1280px: 40px buttons, fields and icon buttons; 32px small buttons and chips; 48px tab bar items. 44px only for the sign-in form and the touch areas around flow-canvas dots.
- Tooltips only with a pointer; with touch, controls carry a visible label or sit in a labelled menu.
- The iPhone home indicator inset sits below the tab bar; the bar's own content stays centred.
- Real behaviour only; keep public contracts and OMS module isolation.

## Phases

| # | Phase | Status |
|---|-------|--------|
| 1 | Shell: breakpoints, phone top bar, tab bar, account sheet, page picker; tablet labelled rail, flyout, overlay or pushed sidebar; tooltips with a pointer only | done (e377fb0) — [phase-01](phase-01-shell.md) |
| 2 | Shared primitives: compact control scale below 1280px, drawers as bottom sheets on phone, dock above or in place of the tab bar, full-width toasts, confirm as a bottom sheet | done (e377fb0) — [phase-02](phase-02-shared-primitives.md) |
| 3 | Lists and tables: one card per row on phone, fewer columns on tablet, hover-only controls always visible on touch | done (e377fb0) — [phase-03](phase-03-lists.md) |
| 4 | Pages: Home, Stores, Metafields, Flows and runs, Functions, Database, Works, Organization, Auth | done (f1078dc) — [phase-04](phase-04-pages.md) |
| 5 | Editors: GraphQL and Functions as tabs on phone, stacked or side by side on tablet; flow builder outline on phone and touch canvas on tablet | done (906e13d) — [phase-05](phase-05-editors.md) |

## Acceptance criteria

- At 390, 834, 1180 and 1440px wide, each page matches its board (or the desktop board at 1440) in structure, sizes and copy, in dark and light.
- Nothing needs hover to be reached on touch.
- `pnpm check:ci`, `pnpm check-types`, unit tests and the e2e suite (chromium and mobile projects) pass.

## Acceptance pass (2026-12-16)

Every signed-in page was opened at 390, 834, 1180 and 1440px on real data, with a script that reports sideways overflow and controls under 28px below 1280px, and screenshots in the light theme at 390 and 834.

- No page overflows sideways at any width.
- Raised to the touch scale below 1280px: switch hit areas (40px), the rows of labelled switches, header crumb links, the function file tree rows and their menu, the open file's close button, the GraphQL Response/Cost tabs and wrap toggle, and the OMS text actions (Cron syntax help, Debug logs links).
- Below 1024px, leading crumbs without a link (the section name the rail already shows) are hidden, and the flow builder hides its "saved" chip so the flow's name and the Editor/Runs tabs fit.
- Kept as is: store names in the stores table on tablets, since the row's 40px Edit button does the same; the React Flow attribution link.
- Not covered: the auth pages (signed out) in this pass; they were checked in phase 4.
