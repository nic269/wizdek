"use client";

import type { ComponentProps, ReactNode } from "react";
import type { ActionState } from "../hooks/use-action";
import { Check, LoaderCircle } from "../icons";
import { cn } from "../lib/cn";
import { Button } from "./ui/button";

const RING = 43.98; // 2πr for r = 7

/** A circular progress mark that replaces an action's icon. */
export const ProgressRing = ({
  pct,
  stroke = "var(--wz-accent)",
  track = "var(--wz-border)",
}: {
  pct: number;
  stroke?: string;
  track?: string;
}) => (
  <svg aria-hidden="true" height="16" viewBox="0 0 18 18" width="16">
    <circle cx="9" cy="9" fill="none" r="7" stroke={track} strokeWidth="2.25" />
    <circle
      cx="9"
      cy="9"
      fill="none"
      r="7"
      stroke={stroke}
      strokeDasharray={RING}
      strokeDashoffset={(RING * (1 - pct / 100)).toFixed(2)}
      strokeLinecap="round"
      strokeWidth="2.25"
      transform="rotate(-90 9 9)"
    />
  </svg>
);

const Spinner = ({ size }: { size: 15 | 16 }) => (
  <LoaderCircle
    aria-hidden="true"
    className={cn("animate-spin", size === 15 ? "size-[15px]" : "size-4")}
  />
);

/** Says the outcome to screen readers; the control shows it to everyone else. */
const Announce = ({ text }: { text: string }) => (
  <span className="sr-only" role="status">
    {text}
  </span>
);

type ButtonBase = Omit<
  ComponentProps<typeof Button>,
  "children" | "onClick" | "value"
>;

/**
 * A labeled action whose label narrates its state: "Back up now", then
 * "Starting backup…", "Backing up… 42%" and "Backed up". Give it a min-width
 * that holds the longest label so the row never shifts.
 */
export const ActionButton = ({
  action,
  children,
  className,
  doneLabel,
  pendingLabel,
  progressLabel,
  variant = "default",
  ...props
}: ButtonBase & {
  action: ActionState;
  /** The idle label. */
  children: ReactNode;
  doneLabel: string;
  pendingLabel: string;
  progressLabel?: ((pct: number) => string) | undefined;
}) => {
  const { pct, phase } = action;
  const primary = variant === "default" || variant === undefined;
  let content: ReactNode = <span className="wz-swap">{children}</span>;
  if (phase === "pending" || (phase === "progress" && !progressLabel)) {
    content = (
      <span className="wz-swap">
        <Spinner size={15} />
        {pendingLabel}
      </span>
    );
  } else if (phase === "progress" && progressLabel) {
    content = (
      <span className="wz-swap">
        <ProgressRing
          pct={pct}
          stroke={primary ? "var(--wz-on-pri)" : "var(--wz-accent)"}
          track={
            primary
              ? "color-mix(in srgb, var(--wz-shadow) 18%, transparent)"
              : "var(--wz-border)"
          }
        />
        {progressLabel(pct)}
      </span>
    );
  } else if (phase === "done") {
    content = (
      <span className="wz-swap">
        <Check aria-hidden="true" className="size-[15px] stroke-[2.25]" />
        {doneLabel}
      </span>
    );
  }
  return (
    <Button
      {...props}
      aria-busy={action.busy}
      className={cn("tabular-nums", className)}
      onClick={() => {
        action.trigger();
      }}
      type="button"
      variant={variant}
    >
      {content}
      <Announce text={phase === "done" ? doneLabel : ""} />
    </Button>
  );
};

/**
 * An icon action for table rows: the icon turns into the progress, and the
 * button widens only to fit the percentage. Success holds a green check;
 * a failure flashes a red ring while the toast explains it.
 */
export const IconAction = ({
  action,
  className,
  doneLabel = "Done",
  icon,
  label,
  ...props
}: Omit<ButtonBase, "aria-label" | "size" | "variant"> & {
  action: ActionState;
  doneLabel?: string;
  icon: ReactNode;
  /** The tooltip and accessible name. */
  label: string;
}) => {
  const { pct, phase } = action;
  let content: ReactNode = <span className="wz-swap">{icon}</span>;
  if (phase === "pending") {
    content = (
      <span className="wz-swap">
        <Spinner size={16} />
      </span>
    );
  } else if (phase === "progress") {
    content = (
      <span className="wz-swap gap-1.5">
        <ProgressRing pct={pct} />
        <span>{pct}%</span>
      </span>
    );
  } else if (phase === "done") {
    content = (
      <span className="wz-swap">
        <Check aria-hidden="true" className="text-wz-green-2 size-4 stroke-2" />
      </span>
    );
  }
  return (
    <Button
      {...props}
      aria-busy={action.busy}
      aria-label={label}
      className={cn(
        "wz-tip h-8 min-w-8 gap-1.5 px-2 text-[12px] tabular-nums [&_svg:not([class*='size-'])]:size-4",
        action.busy && "bg-wz-raised text-wz-fg",
        phase === "failed" &&
          "shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--wz-red)_45%,transparent)]",
        className
      )}
      onClick={() => {
        action.trigger();
      }}
      type="button"
      variant="ghost"
    >
      {content}
      <Announce text={phase === "done" ? doneLabel : ""} />
    </Button>
  );
};
