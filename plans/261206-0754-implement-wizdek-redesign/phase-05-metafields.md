# Phase 5: Metafields

## Context

- Board: Metafields (states Definitions, Create, Copy, No store, No permission).
- Code: `apps/app/app/shopify/metafields/*`, `apps/app/app/shell/use-sidebar-sections.ts`, design-system `dock` (`DockConfirm.extraAction`), `env-tag` (`EnvPill short`), `styles/wizdek-ui.css` (`.wz-flash`), fake Shopify `packages/shopify/src/testing/fake-metafields.ts`.

## Requirements

1. Header: Shopify / Metafields / resource picker crumb with definition counts; store picker at the right with environment pill and connection status.
2. Sidebar: on the page with a store, the Shopify tab lists the resources (Commerce, Content, Store) with counts and the current one highlighted.
3. Definitions table: select all, name and description, namespace.key, type (with metaobject name and List pill), values count, Edit and Delete; inline delete confirm under the row; search, refresh, count; loading, error, empty and no-match states; rows flash after create or save.
4. Create drawer: several rows at once (name, namespace.key, type, One value | List, description), metaobject picker for reference types, per-row errors, partial failure keeps only the failed rows.
5. Edit drawer: name and description; namespace, key and type read-only.
6. Copy drawer: destination store cards with match counts, per-definition preview (already exists, will be created, needs a metaobject, blocked), destination metaobject mapping, re-check before writing.
7. Selection dock: Copy to store, Delete selected with a confirm.

## Result (2026-12-06)

- The URL holds the store and resource (`?store=&resource=`); the last store per organization is remembered and restored when the link has none. Without a store the page shows the board's "Choose a store" card with "Use {first connected store}".
- Deleting a definition asks whether its stored values go too (user decision): "Delete definition only" or "Delete with values" in the row confirm, "Definitions only" or "Delete with values" in the dock confirm. With no stored values there is a single Delete.
- Without `graphql:mutate` the page is read-only: Create, Edit, Delete and the dock actions are disabled with the reason. Without `graphql:query` the board's "You can't manage metafields yet" card links to Access.
- The board's list note "Stores up to 128 values, in order." reads "Stores a list of values, in order.": the limit couldn't be confirmed against Shopify's docs.
- The create drawer title follows the board's wording ("Create products definitions").
- No API changes: the page uses the existing audited GraphQL proxy.

The user confirmed the "Stores a list of values, in order." note, the disabled read-only actions and the remembered store per organization (2026-12-06).

## Fixes outside this page

- Right drawers ignored their own width (the sheet's `data-[side=right]:w-[500px]` won over a plain `w-*`), so every drawer was 500px. The store, app, metafields create (860px), copy (560px) and edit (480px) drawers now set the width with the same variant. Database and OMS drawers still use the plain class; they belong to their own phases.
- The short staging label is "Stg", as on every board (was "Stag").

## Verification

- `pnpm check:ci`, `pnpm check-types`, app unit tests (147), `@repo/shopify` unit tests (67, including the fake's metafield definitions).
- E2e `metafields.spec.ts` against the fake Shopify: choose a store, batch create with one reserved-namespace failure, search, edit with the row flash, delete one keeping values, copy preview ("Already exists · skipped", since every fake store shares its definitions), bulk delete with values from the dock, and switching resource from the breadcrumb and the sidebar. `stores`, `graphql-console`, `flow-run` and `drawers` specs still pass.
- Checked the empty, table, create, delete confirm, dock confirm, copy, resource and store pickers in dark, and the table and create drawer in light, at 1440×900.
