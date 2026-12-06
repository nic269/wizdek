# Phase 1: tokens and shell

## Context

- Boards: the sidebar, rail and flyout shared by every board (canvas generator `side_parts.py`, `side_global_parts.py`), the header of each board, and the Tokens board.
- Code: `packages/design-system/src/components/app-shell.tsx`, `packages/design-system/src/styles/wizdek-tokens.css`, `theme-contract.css`, `apps/app/app/shell/*`.

## Requirements

1. Port the canvas palette as `--wz-*` tokens (dark in `:root.dark`, light in `:root`) and expose them to Tailwind as `wz-*` colors.
2. Expanded sidebar (248px): wordmark and version; organization switcher (tile, name, "Role · N stores", menu with create); six section tabs as an icon grid with tooltips and status dots; a filter when the section has a list; the section's pages with badges; the section's contextual list grouped with counts and status dots; the account button at the foot.
3. Choosing a tab only browses; the tab of the current page is selected on navigation.
4. Collapsed rail (64px): logo that turns into the expand button on hover, organization tile, section icons (current section marked), search, account tile. A section icon opens a 276px flyout with the section's pages, filter and list, and a pin that reopens the sidebar.
5. Account menu: name and email, Theme (Dark / Light / System segmented with a sliding thumb), Settings, Sign out.
6. Header: sidebar toggle, divider, breadcrumb, page actions on the right. ⌘B toggles and is remembered; ⌘K opens search.
7. Contextual lists from real data: Home → needs attention (stores to reconnect, failed runs); Shopify → stores; Automation → flows; Data → database connections; Works → OMS connections (wired in phase 10); Organization → none.
8. Below 820px, keep the top bar and the left sheet, with the same sections.

## Validation

- Lint, typecheck and design-system tests pass.
- In the running app, in dark and light: expanded, collapsed with flyout, organization menu, account menu with the theme switcher, ⌘B.

## Result (2026-12-06)

- `--wz-*` palette (66 tokens) in `wizdek-tokens.css`, exposed as `wz-*` Tailwind colors; `wizdek-ui.css` holds the canvas tooltips (`wz-tip`, `wz-tipb`, `wz-tipr`), `wz-up`, `wz-pulse`, `wz-thumb`, `wz-swap`.
- `AppShell` takes `sections` (pages, badges, dot, grouped list with filter and item actions) and render props for the organization switcher and account menu in sidebar or rail placement.
- App: `use-sidebar-sections.ts` builds the lists from real data (needs attention, stores, flows, connections). The Works list waits for phase 10.
- Organization switcher with the inline create form and the board's messages; account menu with the Dark / Light / System control.
- Checked in the running app: expanded sidebar, rail and flyout, organization menu and create validation, account menu, theme switch to light and back, ⌘B. The test organization has no stores, flows or connections, so filled lists were not seen.
- Lint, typecheck and the design-system and config tests pass. In e2e, the auth spec passes. The stores spec fails when it connects a store, because the reused dev server is not pointed at the fake Shopify server ("StoreHealthCheck failed: Not Found").
