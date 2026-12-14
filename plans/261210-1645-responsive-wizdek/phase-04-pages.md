# Phase 4 — Pages

Status: done 2026-12-14.

Boards: PhoneHome, PhoneStores, PhoneMetafields, PhoneDatabase, PhoneFlowRuns, PhoneFunctions, PhoneWorks, PhoneAccount, PhoneSignIn, TabletStores, TabletWorks.

## What changed

- Phone header (design system):
  - `Crumbs` hides the breadcrumb on phones. When an earlier crumb has a link, phones get a back button to it with the current page's name ("‹ Tag big orders from CSV"); otherwise nothing, since the page title names the page. `ShellHeader` takes `phoneBack={false}` where the page offers its own way across (OMS).
  - The phone rule that hides an empty header bar ignores parts marked `data-wide-only`, so a page whose header holds only crumbs or wide-only actions shows no bar.
  - `PageTitle` keeps the title and actions on one line on phones and drops the description.
  - `PICKER_FIELD` and `PickerFieldValue`: a picker as a 44px page field with its name above the value.
- Home: compact stat cards, attention and recent runs as one bordered list, quick starts as compact rows (phone-only "Connect store", wide-only "Create a function"), wrapping setup card. Connect store leaves the header on phones.
- Metafields: on phones the title is "Metafields" with a short "Create", and the Store and Resource pickers are two fields under it. The header store picker is wide-only.
- Database: the connection is a field under the title on phones. Backup rows label Download and Delete on phones (`InlineDelete` takes `phoneText`), and "Back up now" fills the row.
- Functions: Global variables is an icon button beside New function on phones, so no header bar.
- Works (OMS), inside the module:
  - Phones show the connection as a 48px field (name, environment, database and revision) with settings and refresh beside it; the header actions and environment pill are wide-only.
  - Panel headers wrap so a wide action drops under the title; custom app rows put their actions under the details.
  - Overview: the three status cards stay in one compact row; recent failed runs are two-line cards (workflow, error, run and time) on phones.
  - Debug logs: phones show the run list, then the chosen run in its place with "All runs" to go back; no run is marked until one is opened. Tablets (640–1023) keep the full-width list and open a run in a drawer; from 1024 the list and details sit side by side. The run facts grid sizes by its own width. The run header wraps; the search keeps room for its icon below 1280px.
  - Scrolling tab rows (OMS tabs, page tabs) bring the chosen tab into view.
- Organization: Members, Invitations, Roles and the Audit log keep fewer columns on phones (no horizontal scroll). The table helpers take `phone` columns and `phoneHidden` labels. Audit details on phones start with the member and target.
- Auth: 44px fields, password toggle and submit on phones, 26px title, 24px side margin, 32px tall links.

## Decisions

- Flow runs keep the Editor/Runs tabs in the header next to the back button, as on wider screens; the board's in-page Steps/Runs switch belongs with the flow builder in phase 5.
- The flow builder header (back button squeezed by tabs and status) is left for phase 5.
- Organization pages have no phone board; they follow the list rules from phase 3.

## Checks

- Browser at 390, 834 and 1440: Home (onboarding), Stores, Metafields, Database (empty), Flows, Flow runs, Functions, Settings, Members, Access (roles and audit), sign-in. OMS pages through the module harness with mocked data at 390 and 834.
- `pnpm check:ci`, `pnpm check-types`, app unit tests (180), OMS isolation check, OMS module browser tests (28).
- Real data as an admin on localhost at 390 and 834: Database with a production connection and backups, OMS overview, debug logs (list, phone detail, tablet drawer), site config, tools and settings.

## Not verified

- Home with a finished setup: the admin organization still has its invite step open, and data was left unchanged.
