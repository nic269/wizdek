"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";
import { TriangleAlert, X } from "../icons";
import { cn } from "../lib/cn";
import { Button } from "./ui/button";

/**
 * A floating toolbar over the content it acts on: a selection's bulk actions
 * or an editor's tools. Never navigation. Icons sit still and get a soft
 * tile on hover; labels are tooltips; destructive actions come last.
 */
export const Dock = ({
  "aria-label": ariaLabel,
  children,
  className,
}: {
  "aria-label": string;
  children: ReactNode;
  className?: string | undefined;
}) => (
  <div
    aria-label={ariaLabel}
    className={cn(
      "border-wz-border flex w-max items-center gap-1 rounded-[16px] border bg-[color-mix(in_srgb,var(--wz-surface)_94%,transparent)] p-1.5 shadow-[0_18px_44px_color-mix(in_srgb,var(--wz-shadow)_50%,transparent)] backdrop-blur-[10px]",
      className
    )}
    role="toolbar"
  >
    {children}
  </div>
);

export const DockSeparator = () => (
  <span aria-hidden="true" className="bg-wz-border mx-1 h-[22px] w-px" />
);

/** One icon of a dock, labeled by its tooltip. */
export const DockButton = ({
  badge,
  children,
  danger = false,
  disabled,
  label,
  onClick,
  pressed,
}: {
  /** A count on the icon, such as problems found. */
  badge?: number | string | undefined;
  /** The icon. */
  children: ReactNode;
  /** Turns red on hover; put it last, after a separator. */
  danger?: boolean;
  disabled?: boolean | undefined;
  label: string;
  onClick: () => void;
  /** For a panel toggle: a dot under the icon while its panel is open. */
  pressed?: boolean | undefined;
}) => (
  <button
    aria-label={label}
    aria-pressed={pressed}
    className={cn(
      "wz-dk wz-tip [&_svg]:size-[18px] [&_svg]:stroke-[1.75]",
      danger && "wz-dk-red"
    )}
    disabled={disabled}
    onClick={onClick}
    type="button"
  >
    {children}
    {badge === undefined ? null : (
      <span className="bg-wz-red absolute top-0.5 right-0.5 grid h-[15px] min-w-[15px] place-items-center rounded-full px-1 text-[10px] font-semibold text-white">
        {badge}
      </span>
    )}
    {pressed ? (
      <span
        aria-hidden="true"
        className="bg-wz-accent-2 absolute bottom-px left-1/2 -ml-0.5 size-1 rounded-full"
      />
    ) : null}
  </button>
);

/**
 * The dock that appears with the first checked row: the count, a clear
 * button, then the actions. It floats 20px above the bottom of its
 * positioned container.
 */
export const SelectionDock = ({
  children,
  count,
  onClear,
}: {
  /** The actions: `DockButton`s, then `DockSeparator` and the danger ones. */
  children: ReactNode;
  count: number;
  onClear: () => void;
}) => (
  <Dock
    aria-label="Actions for the selection"
    className="wz-up absolute inset-x-0 bottom-5 z-15 mx-auto"
  >
    <span className="pr-1.5 pl-2.5 text-[13px] font-medium whitespace-nowrap tabular-nums">
      {count} selected
    </span>
    <button
      aria-label="Clear selection"
      className="wz-dk wz-tip [&_svg]:size-4 [&_svg]:stroke-2"
      onClick={onClear}
      type="button"
    >
      <X />
    </button>
    <DockSeparator />
    {children}
  </Dock>
);

/**
 * The confirm for a destructive or production write, shown above the dock
 * that asked for it. `danger` adds the red border and warning icon used for
 * production writes.
 */
export const DockConfirm = ({
  busy = false,
  className,
  confirmLabel,
  description,
  danger = false,
  extraAction,
  onCancel,
  onConfirm,
  title,
}: {
  busy?: boolean;
  className?: string | undefined;
  confirmLabel: string;
  description: ReactNode;
  danger?: boolean;
  /** A second, milder way to confirm, shown before the main button. */
  extraAction?: { label: string; onClick: () => void } | undefined;
  onCancel: () => void;
  onConfirm: () => void;
  title: string;
}) => {
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  useEffect(() => {
    cancel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        cancelRef.current();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div
      aria-labelledby={titleId}
      className={cn(
        "wz-up absolute inset-x-0 bottom-[84px] z-16 mx-auto flex w-[420px] max-w-[calc(100%-32px)] flex-col gap-3 rounded-[14px] border p-4 shadow-[0_18px_44px_color-mix(in_srgb,var(--wz-shadow)_55%,transparent)]",
        danger
          ? "bg-wz-surface border-[color-mix(in_srgb,var(--wz-red)_40%,transparent)]"
          : "bg-wz-raised border-wz-border",
        className
      )}
      role="alertdialog"
    >
      <div className="flex gap-2.5">
        {danger ? (
          <TriangleAlert
            aria-hidden="true"
            className="text-wz-red-2 mt-px size-[18px] flex-none stroke-[1.75]"
          />
        ) : null}
        <div className="flex flex-col gap-0.5">
          <span className="font-semibold" id={titleId}>
            {title}
          </span>
          <span className="text-wz-fg-3 text-[13px]">{description}</span>
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button
          disabled={busy}
          onClick={onCancel}
          ref={cancel}
          variant={danger ? "secondary" : "ghost"}
        >
          Cancel
        </Button>
        {extraAction ? (
          <Button
            disabled={busy}
            onClick={extraAction.onClick}
            variant="secondary"
          >
            {extraAction.label}
          </Button>
        ) : null}
        <Button
          aria-busy={busy}
          disabled={busy}
          onClick={onConfirm}
          variant="danger"
        >
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
};
