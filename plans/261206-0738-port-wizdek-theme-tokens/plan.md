# Port the Wizdek dark and light theme tokens into the app

Status: done, not committed (2026-12-06)

## Outcome

The app renders the redesign palette from the design canvas: dark by default, with an equivalent light theme. Both themes come from CSS tokens, so screens are not restyled one by one.

Source of the values: the "Theme tokens · dark and light" board on the Wizdek redesign canvas (https://claude.ai/artifact/M53gF8CBVxupuCWk6hyqBr).

## Constraints

- Keep the existing token contract. Components keep using the shadcn roles (`--background`, `--primary`, …) and the Wizdek roles (`--sunken`, `--status-*`, `--prod-*`, …). Only their values change, and a `.dark` value is added for each.
- `apps/app/app/theme.tweakcn.css` must stay inside what `theme-parser.mjs` accepts: `:root` and `.dark` blocks with shadcn tokens.
- Text tokens keep at least 4.5:1 contrast on their usual surface in both themes.

## Non-goals

- The redesign's layout changes (icon rail sidebar, dock, drawers).
- The theme switcher in the account menu. It is a separate UI change.
- Removing the unused `.theme-console` block.

## Changes

1. `apps/app/app/theme.tweakcn.css`: new light values in `:root`, new `.dark` block.
2. `packages/design-system/src/styles/wizdek-tokens.css`: new light values plus a `:root.dark` block for every Wizdek role. Add an `--overlay` token for dialog and sheet backdrops.
3. Replace the few light-only literal colors in components with tokens (dialog, sheet and alert-dialog backdrops, flow node selection ring, run trace lane colors).
4. `apps/app/app/layout.tsx`: default theme `dark`, System allowed.
5. Monaco editors follow the app theme. `apps/app/app/lib/editor-themes.ts` holds the dark and light syntax palettes; the GraphQL console and the Functions code editor switch between them.

## Acceptance criteria

- `theme.test.mjs` passes, and the app's CSS builds through the theme PostCSS adapter.
- Typecheck and lint pass for the touched packages.
- No light-only literal color is left in the touched components.
- The app loads in dark by default. Adding the `light` class to the root element switches to the light values.

## Verification (2026-12-06)

- `vitest run tooling` in the design system: 24 tests pass.
- Biome check on the changed files and `tsc --noEmit` in `apps/app` and `packages/design-system` pass.
- `apps/app/app/styles.css` compiles through the theme adapter and Tailwind with no warnings. The output has the light `:root` and the `.dark` values, plus `.bg-overlay`.
- In the running app, a browser with no saved theme loads dark. Setting the saved theme to `light` loads the light values. The Functions editor uses `wizdek-code-dark` or `wizdek-code-light` to match.
- Not checked in the browser: the GraphQL editor, because the test organization has no connected store.
