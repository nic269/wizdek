# Phase 2: shared primitives

## Context

- Board: Actions (icon action, labeled action, copy, inline confirm, dock, toasts, rules), plus the shared helpers every board uses (`btn`, `seg`, `link_seg`, `drawer`, `TOAST`, `dock`, `chip` in the canvas generator).
- Code: `packages/design-system/src/components/*`, `components/ui/{button,sheet,sonner,alert-dialog}.tsx`, `hooks/use-action.ts`, `lib/toast.ts`, `styles/wizdek-ui.css`.

## Requirements

1. Buttons as on the boards: white primary, secondary, ghost, red confirm, red-text destructive, link; 8px radius, 13px, disabled at 45%.
2. Action controls carry their own states: pending after 150 ms and shown at least 400 ms, live progress, success held on the control (1.5 s), failure resets the control and raises a toast with Retry. The min-width holds the longest label.
3. Button tab groups with a sliding thumb for filters, view switches and sub-page navigation.
4. Drawer: a panel 8px off the edges, 500px, 14px radius, 24px slide with fade, header, scrolling body and footer.
5. Status pill: 20px, 11px, dot that pulses while running.
6. Toasts bottom right, 360px; success leaves after 5 s, errors stay until dismissed.
7. Dock for selections and editors (never navigation); destructive icons last and red on hover; the confirm for production or irreversible writes sits above the dock.
8. Copy swaps to a green check for 1.5 s with no toast. Inline delete: "Delete?" for 3 s, then the caller's toast offers Undo.

## Result (2026-12-06)

- `Button` variants restyled to the board classes (`wz-pri`, `wz-btn2`, `wz-ghost`, `wz-red`, red-text secondary, `wz-link`).
- `useAction` hook with `ActionButton` (labeled, narrated states, progress ring) and `IconAction` (row icon, ring and percentage, red ring on failure).
- `SegmentedControl` and `NavTabs` are thumb tab groups (`TAB_TRACK`, `TabThumb`, `TAB_BUTTON`); tabs use `role="tab"` as on the boards.
- `Sheet` right side is the board drawer; `SheetBody` added. `AlertDialog` is the 420px confirm card.
- `StatusBadge` sized as the board pill. `Toaster` restyled; `toast.error` defaults to staying until dismissed.
- New: `Dock`, `DockButton`, `DockSeparator`, `SelectionDock`, `DockConfirm`, `InlineDelete`. `CopyAction` follows the board; the old glyph animation CSS is removed.
- Checked in the running app, dark and light: buttons, the Global variables drawer, tab group in the flow header and the flow filters, toasts (success, promise). The dock, action buttons and inline delete have no page using them yet; pages adopt them in their phases.
- E2E: `docs/architecture.md` explains how to run `pnpm dev` against the fake Shopify server and runner. The specs now expect tabs instead of buttons for tab groups, the bottom-right toasts, a toast when a copy fails, and the 24px drawer slide. Full suite: 44 passed, 14 skipped (chromium and mobile).
- Lint (`pnpm check:ci`), `pnpm check-types` and the app and design-system unit tests pass.
