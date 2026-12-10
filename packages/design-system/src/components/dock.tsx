"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";
import { TriangleAlert, X } from "../icons";
import { cn } from "../lib/cn";
import { Button } from "./ui/button";

/**
 * A floating toolbar over the content it acts on: a selection's bulk actions
 * or an editor's tools. Never navigation. Icons sit still and get a soft
 * tile on hover; labels are tooltips with a pointer and sit under the icon
 * with touch; destructive actions come last. On phones it spans the width.
 */
export const Dock = ({
  "aria-label": ariaLabel,
  children,
  className,
  selection = false,
}: {
  "aria-label": string;
  children: ReactNode;
  className?: string | undefined;
  /** A selection's dock, which takes the place of the phone's tab bar. */
  selection?: boolean;
}) => (
  <div
    aria-label={ariaLabel}
    className={cn(
      "border-wz-border max-sm:bg-wz-raised flex w-max items-center gap-1 rounded-[16px] border bg-[color-mix(in_srgb,var(--wz-surface)_94%,transparent)] p-1.5 shadow-[0_18px_44px_color-mix(in_srgb,var(--wz-shadow)_50%,transparent)] backdrop-blur-[10px] max-sm:h-[52px] max-sm:w-auto max-sm:gap-0.5 max-sm:py-0 max-sm:pr-1.5 max-sm:pl-1",
      className
    )}
    data-selection-dock={selection ? "" : undefined}
    role="toolbar"
  >
    {children}
  </div>
);

/** A rule before the destructive actions; phones drop it for room. */
export const DockSeparator = () => (
  <span
    aria-hidden="true"
    className="bg-wz-border mx-1 h-[22px] w-px flex-none max-sm:hidden"
  />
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
  shortLabel,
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
  /**
   * The word under the icon with touch, where there are no tooltips.
   * Defaults to the label without its shortcut ("Save · ⌘S" gives "Save").
   */
  shortLabel?: string | undefined;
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
    <span aria-hidden="true" className="wz-dk-label">
      {shortLabel ?? label.split(" · ")[0]}
    </span>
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
    // On phones it takes the place of the tab bar, which hides meanwhile.
    className="wz-up absolute inset-x-0 bottom-5 z-15 mx-auto max-sm:fixed max-sm:inset-x-2.5 max-sm:bottom-[calc(8px+env(safe-area-inset-bottom))] max-sm:z-30 max-sm:mx-0"
    selection
  >
    <span className="pr-1.5 pl-2.5 text-[13px] font-medium whitespace-nowrap tabular-nums max-sm:flex-1 max-sm:pl-1">
      {count}
      {/* Phones keep the number only: the actions need the room. */}
      <span className="max-sm:sr-only"> selected</span>
    </span>
    <button
      aria-label="Clear selection"
      className="wz-dk wz-tip max-sm:order-first max-sm:size-10 [&_svg]:size-4 [&_svg]:stroke-2 max-sm:[&_svg]:size-[18px]"
      onClick={onClear}
      type="button"
    >
      <X />
    </button>
    <DockSeparator />
    <div className="contents max-sm:flex max-sm:min-w-0 max-sm:flex-initial max-sm:[scrollbar-width:none] max-sm:overflow-x-auto">
      {children}
    </div>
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
    <>
      {/* On phones the confirm is a bottom sheet over a scrim. */}
      <button
        aria-hidden="true"
        className="bg-overlay fixed inset-0 z-50 hidden border-0 p-0 max-sm:block"
        onClick={onCancel}
        tabIndex={-1}
        type="button"
      />
      <div
        aria-labelledby={titleId}
        className={cn(
          "wz-up absolute inset-x-0 bottom-[84px] z-16 mx-auto flex w-[420px] max-w-[calc(100%-32px)] flex-col gap-3 rounded-[14px] border p-4 shadow-[0_18px_44px_color-mix(in_srgb,var(--wz-shadow)_55%,transparent)] max-sm:fixed max-sm:bottom-0 max-sm:z-50 max-sm:w-full max-sm:max-w-none max-sm:rounded-none max-sm:rounded-t-[18px] max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[calc(16px+env(safe-area-inset-bottom))]",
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
        <div className="flex justify-end gap-2 max-sm:flex-col-reverse max-sm:[&>*]:w-full">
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
    </>
  );
};
