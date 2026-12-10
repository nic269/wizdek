# Phase 2 — Shared primitives

Status: implemented 2026-12-10, not committed.

Boards: Main (control sizes, dock, toasts, production writes), PhoneStores (selection dock), PhoneConnect (drawer as a bottom sheet), PhoneGraphQL (editor dock), TabletStores (420px drawer).

## What changed

- Touch scale below 1280px, in the design-system primitives so every page gets it:
  - `Button`: default, `lg` and icon sizes → 40px (10px radius, 14px text); `sm`, `xs`, `icon-sm` and `icon-xs` → 32px.
  - `Input`, `Textarea`, `InputGroup`, `SearchInput` and the select trigger → 40px; select and dropdown menu items → 40px rows.
  - Button tab groups (`SegmentedControl`, `NavTabs`): 32px tabs; on phones the group spans the width with equal tabs, and when the labels do not fit it keeps their width and scrolls sideways (the Stores filter has four tabs with long labels).
  - `InlineDelete`: 40px.
  - Buttons beside a page title (`PageTitle` actions) stay 32px, as the boards' header create buttons.
- Drawers (`SheetContent side="right"`): 420px wide on tablet portrait; on phones a bottom sheet with a grabber, the footer sticky at the bottom and the safe-area inset below it.
- `Dialog` and `AlertDialog`: bottom sheets on phones.
- `DockConfirm` (production writes and bulk deletes): a bottom sheet over a scrim on phones, buttons stacked full width.
- Dock: on phones it spans the width at 52px; with touch or on phones each icon shows its word under it (`shortLabel`, defaulting to the label without its shortcut). The selection dock takes the place of the tab bar on phones (`Dock selection` marks it) and shows the count without the word "selected", which stays for screen readers, so five labelled actions fit at 390px.
- Toasts on phones: full width less 8px a side, under the top bar.
- Rows that pair a read-only box with buttons (store secrets, health check, OMS secrets and API key) take 40px on touch widths, so box and buttons stay on one line.

- Table scrollers (stores, Shopify apps, flows) are positioned, so the hidden "Actions" header label no longer widens the page on phones.

## Decisions

- Phone fields use 16px text, not the boards' 14px: iOS Safari zooms the page into any field under 16px. Accepted by the user.
- The Next dev badge stays off (`devIndicators: false`): it covered the tab bar. Accepted by the user.

## Validation

- Lint, types, design-system tests (24) and app tests (180) pass.
- Full e2e: 58 passed, 17 skipped, 1 failed (mobile store secrets row: box and buttons misaligned). After the fix the stores spec passes on both projects (11 passed, 1 skipped).
- Selection dock checked on phone with a connected store (fake Shopify): tab bar hidden, X, count and five labelled actions fit; Disconnect confirm opens as a bottom sheet. On tablet the dock floats as on desktop; labels show only with touch.
- After the dock fixes: stores, database, metafields and drawers specs pass on both projects (19 passed, 3 skipped).
- Browser: 390px (drawer as bottom sheet, 40px controls, 32px title button), 834px (420px drawer), 1440px (desktop sizes unchanged).
