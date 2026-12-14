"use client";

import { useEffect, useRef, useState } from "react";
import { Trash2 } from "../icons";
import { cn } from "../lib/cn";

/** How long "Delete?" waits for the second click before it reverts. */
const CONFIRM_WINDOW_MS = 3000;

/**
 * A row's delete for data that can be undone: the first click turns the
 * trash icon into "Delete?", the second deletes, and the caller raises a
 * toast with Undo. Production writes and anything that can't be undone keep
 * a confirm dialog instead.
 */
export const InlineDelete = ({
  className,
  confirmLabel = "Delete?",
  disabled,
  label,
  onConfirm,
  phoneText,
  tooltip,
}: {
  className?: string | undefined;
  confirmLabel?: string;
  disabled?: boolean | undefined;
  /** The trash button's tooltip and accessible name, e.g. "Delete backup". */
  label: string;
  onConfirm: () => void;
  /** Visible text beside the trash icon on phones, where tooltips can't show. */
  phoneText?: string | undefined;
  /** A shorter visible tooltip than the label, e.g. "Delete". */
  tooltip?: string | undefined;
}) => {
  const [asking, setAsking] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    []
  );
  useEffect(() => {
    if (asking) {
      confirm.current?.focus();
    }
  }, [asking]);

  if (asking) {
    return (
      <button
        className={cn(
          "text-wz-red-2 focus-visible:outline-wz-accent h-8 rounded-[8px] border border-[color-mix(in_srgb,var(--wz-red)_40%,transparent)] bg-[color-mix(in_srgb,var(--wz-red)_12%,transparent)] px-2.5 text-[12px] font-medium whitespace-nowrap outline-none focus-visible:outline-2 focus-visible:outline-offset-2 max-xl:h-10 max-xl:rounded-[10px] max-xl:px-3 max-xl:text-[13px]",
          className
        )}
        onClick={() => {
          if (timer.current) {
            clearTimeout(timer.current);
          }
          setAsking(false);
          onConfirm();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setAsking(false);
          }
        }}
        ref={confirm}
        type="button"
      >
        {confirmLabel}
      </button>
    );
  }
  return (
    <button
      aria-label={label}
      className={cn(
        "wz-tip text-wz-fg-3 focus-visible:outline-wz-accent hover:text-wz-red-2 grid size-8 place-items-center rounded-[8px] border border-transparent bg-transparent outline-none hover:bg-[color-mix(in_srgb,var(--wz-red)_14%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-45 max-xl:size-10 max-xl:rounded-[10px] [&_svg]:size-[15px] [&_svg]:stroke-[1.75]",
        phoneText &&
          "max-sm:flex max-sm:w-auto max-sm:gap-1.5 max-sm:px-3 max-sm:text-[13px]",
        className
      )}
      data-tip={tooltip}
      disabled={disabled}
      onClick={() => {
        setAsking(true);
        timer.current = setTimeout(() => setAsking(false), CONFIRM_WINDOW_MS);
      }}
      type="button"
    >
      <Trash2 aria-hidden="true" />
      {phoneText ? (
        <span aria-hidden="true" className="sm:hidden">
          {phoneText}
        </span>
      ) : null}
    </button>
  );
};
