/**
 * A card that picks one of a few options, such as an environment or a
 * connection method. The picked card keeps its accent look on hover, only a
 * shade stronger, instead of taking the hover look of the other cards.
 */
const BASE =
  "border outline-none transition-colors focus-visible:ring-2 focus-visible:ring-wz-accent has-focus-visible:ring-2 has-focus-visible:ring-wz-accent";
const IDLE =
  "border-wz-border bg-wz-panel hover:border-wz-border-3 hover:bg-wz-line-1";
const PICKED =
  "border-[color-mix(in_srgb,var(--wz-accent)_55%,transparent)] bg-[color-mix(in_srgb,var(--wz-accent)_7%,transparent)] hover:border-[color-mix(in_srgb,var(--wz-accent)_75%,transparent)] hover:bg-[color-mix(in_srgb,var(--wz-accent)_11%,transparent)]";

export const choiceCard = (picked: boolean) =>
  `${BASE} ${picked ? PICKED : IDLE}`;
