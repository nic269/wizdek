# Phase 5 — Editors

Status: done 2026-12-16.

Boards: PhoneGraphQL, PhoneFunction, PhoneFlowEditor, TabletGraphQL (landscape), TabletFlowBuilder (landscape), plus PhoneFlowRuns for the in-page Steps/Runs switch.

## Outcome

The three editors work by touch on phones and tablets. Desktop (1280 and up) is unchanged.

## GraphQL console (`apps/app/app/graphql/`)

- Phone:
  - The header bar goes away. The title row is the page title plus a 40px menu button holding Docs, Explorer and History.
  - Store and API version pickers sit as a row under the title.
  - A three-way segmented switch picks one pane at a time: Query, Variables or Response. A dot on Response means a new result that hasn't been looked at.
  - The status line (HTTP status, time, cost) sits above the editor after a run.
  - A floating toolbar at the bottom holds Run, Prettify, Save and Copy, each with a visible label. Docs, Explorer and History open as a sheet over the page.
- Tablet (640–1279):
  - Query and response sit side by side as today, with the side panel over the panes instead of pushing them.
  - Variables stay under the query.
  - Dock buttons carry labels.

## Function editor (`apps/app/app/functions/[functionId]/`)

- Phone:
  - Header: back to functions, the function name with its save line, and a "More" menu.
  - Tabs: Code, Run, History, Settings.
  - Code shows a file picker button above the editor.
  - Run shows the action chips, input and output stacked.
  - The toolbar at the bottom: Format, Save, Run.
- Tablet: the file tree and the side panel collapse into the same tabs when the side panel doesn't fit; the editor and output stack.

## Flow builder (`apps/app/app/flows/[flowId]/`)

- Phone, as an outline:
  - Steps run top to bottom; branches are indented under their If or Switch with a labelled branch header.
  - Each gap has an add button, which opens an "Add a step" sheet with search.
  - Tapping a step opens a bottom sheet with its config form and Move up, Move down, Delete and Done. Move swaps a step with its neighbour in a straight chain.
  - A note says that dragging and joining branches need a tablet.
  - Header: back, flow name with status, a "More" menu (activation, versions).
  - A Steps/Runs switch at the top.
  - Toolbar: Run, Check, Versions, Save.
- Tablet:
  - The header is back "Flows", name, status pill and Activation; the run and editor tabs leave the header for the in-page switch.
  - Canvas with zoom controls (40px).
  - The config panel is 360px beside the canvas.
  - Add-step buttons sit on leaf steps.
  - The palette opens in the side panel.
- Flow runs on phones: the same Steps/Runs switch replaces the header tabs.

## Order

1. GraphQL console.
2. Function editor.
3. Flow builder header and the Steps/Runs switch.
4. Phone outline.
5. Tablet canvas touch-ups.

Each step gets checked at 390, 834 and 1440 before the next.

## Checks

- `pnpm check:ci`, `pnpm check-types`, app unit tests (with new tests for the outline order and the move operation), full e2e.
- Browser checks at 390, 834 (portrait), 1194 (landscape) and 1440.

## What shipped, where it differs from the boards

- GraphQL, phone:
  - The document tabs stay above the editor.
  - Docs, Explorer and History sit in a "⋯" menu beside the title.
  - Merge is hidden below 1280.
- GraphQL, tablet:
  - At 640–1023 the query sits above the response.
  - At 1024–1279 the two are split evenly.
  - The side panel overlays the panes below 1280.
- Function editor:
  - Phones and portrait tablets get the tabs Code, Run, Output and History.
  - Settings is an icon in the header that opens the settings drawer.
  - On phones, the file picker is a sheet with the file tree.
- Flow builder, phone:
  - Step settings, Add a step, Validation and Version history open as bottom sheets.
  - The dock holds Validation, History, Save and Run. Steps are added from the outline.
  - Deleting a step from the outline joins the steps before and after it.
- Flow builder, tablet:
  - Below 1024 the side panel opens only when asked, so the canvas gets the width.
  - Zoom in, zoom out and fit buttons appear below 1280.
  - The activation label shows only from 1024.
  - The panel stays 340px, as on desktop.
- Run trace: below 1024 the items list stacks under the run, and the page scrolls as one.
- Run trace header:
  - The crumbs end with the flow name, linking to its runs, then "Run #n".
  - On phones the back button goes to the flow's runs, so the "All runs" link is hidden there.
  - On phones the page heading "Run #n" is screen-reader only, since the header already shows it; the status chip and actions stay.
  - The dock keeps the label "Validation" (the board's "Check" was not adopted).

## Risks

- Monaco editors stay mounted while hidden: GraphiQL keeps one editor per pane, so the phone switch hides panes instead of unmounting them.
- Moving steps changes the graph: only a step with one way in and one way out moves, and branches move as a whole only on the canvas.
