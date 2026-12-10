# Phase 1 — Responsive shell

Status: implemented 2026-12-10, not committed. Checked in the browser at 390, 834, 1180 and 1440px.

Boards: Main (shell notes), PhoneHome, PhoneAccount, PhoneStores (title picker), TabletStores (rail, flyout, header).

## Files

- `packages/design-system/src/components/app-shell.tsx` — breakpoints, phone top bar, tab bar, account sheet, tablet rail, tablet sidebar, header toggle and search.
- `packages/design-system/src/components/page-header.tsx` — `PageTitle` becomes the section page picker on phone.
- `packages/design-system/src/styles/wizdek-ui.css` — tooltips with a pointer only; phone panel header hides when a page puts nothing in it.
- `apps/app/app/shell/{nav.tsx,organization-switcher.tsx,account-menu.tsx}` — the `bar` and `sheet` placements; Organization lives in the account sheet.
- `apps/app/app/layout.tsx` — `viewport-fit=cover` so the safe-area inset is known.
- `tests/e2e/support/user-flows.ts`, `tests/e2e/drawers.spec.ts`, `tests/e2e/stores.spec.ts` — the mobile project opens the account sheet and the tab bar instead of the navigation sheet.

## Steps

1. Phone (< 640): 52px top bar with the organization tile (opens the account sheet) and a 40px search button; full-bleed panel; tab bar of 48px items, centred, active fill behind icon and label, safe-area inset below.
2. Account sheet: organizations (switch, create), the Organization section's pages, the signed-in person, theme, sign out.
3. Page picker: on a section's own page, the h1 opens a menu of that section's pages.
4. Tablet (640–1279): 72px rail (44px organization and account buttons, 60×52 labelled sections, filled when current); flyout with pin and close; the sidebar opens over the page below 1024 and pushes it from 1024; header toggle and "Search ⌘K".
5. Desktop (≥ 1280) unchanged.

## Validation

Typecheck, lint, design-system unit tests, e2e for the shell flows in both projects; in the browser at 390, 834, 1180 and 1440px, dark and light.

## Risk

The mobile e2e helpers depend on "Open navigation"; they move to the account sheet in the same change.

## Notes

- The Next dev badge is turned off (`devIndicators: false`): in every corner it covered the phone's tab bar or top bar. Errors still open the dev overlay.
- Sheets close when the width crosses 640px instead of hiding with CSS; a hidden sheet never finished its closing transition and left its overlay over the page.
- The sidebar-only e2e tests (the list group's add button) skip on the mobile project: phones have no sidebar.
