import { cn } from "../lib/cn";

export type Environment = "PROD" | "STAGING" | "DEV";

const ENV_CLASSES: Record<Environment, string> = {
  DEV: "bg-(--env-dev-bg) text-(--env-dev-fg)",
  PROD: "bg-(--env-prod-bg) text-(--env-prod-fg)",
  STAGING:
    "bg-(--env-staging-bg) text-(--env-staging-fg) shadow-[inset_0_0_0_1px_var(--env-staging-ring)]",
};

/**
 * The risk signal that sits next to every store or database name. It spells
 * the environment out; `compact` is the short 16px form for dense rows.
 */
export const EnvTag = ({
  environment,
  compact = false,
  className,
}: {
  environment: Environment;
  compact?: boolean | undefined;
  className?: string | undefined;
}) => (
  <span
    className={cn(
      "inline-flex shrink-0 items-center rounded-[5px] text-xs leading-none font-semibold tracking-[0.05em] uppercase tabular-nums",
      compact ? "h-4 px-[5px]" : "h-5 px-[7px]",
      ENV_CLASSES[environment],
      className
    )}
    title={compact ? ENVIRONMENT_LABELS[environment] : undefined}
  >
    {compact
      ? ENVIRONMENT_SHORT_LABELS[environment]
      : ENVIRONMENT_LABELS[environment]}
  </span>
);

/** The compact tag text; the full label is then the tag's tooltip. */
export const ENVIRONMENT_SHORT_LABELS: Record<Environment, string> = {
  DEV: "Dev",
  PROD: "Prod",
  STAGING: "Stag",
};

export const ENVIRONMENT_LABELS: Record<Environment, string> = {
  DEV: "Development",
  PROD: "Production",
  STAGING: "Staging",
};

const PILL_TONES: Record<Environment, string> = {
  DEV: "var(--wz-fg-6)",
  PROD: "var(--wz-red)",
  STAGING: "var(--wz-cyan)",
};

const PILL_TEXT: Record<Environment, string> = {
  DEV: "text-wz-fg-2",
  PROD: "text-wz-red-3",
  STAGING: "text-wz-cyan-2",
};

/** The environment as a tinted pill, as in the store and connection tables. */
export const EnvPill = ({
  environment,
  className,
}: {
  environment: Environment;
  className?: string | undefined;
}) => {
  const tone = PILL_TONES[environment];
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center rounded-full px-2 text-[12px] font-medium whitespace-nowrap",
        PILL_TEXT[environment],
        className
      )}
      style={{
        background: `color-mix(in srgb, ${tone} 10%, transparent)`,
        boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${tone} 22%, transparent)`,
      }}
    >
      {ENVIRONMENT_LABELS[environment]}
    </span>
  );
};
