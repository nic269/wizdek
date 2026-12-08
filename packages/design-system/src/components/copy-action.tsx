"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, LoaderCircle } from "../icons";
import { cn } from "../lib/cn";
import { toast } from "../lib/toast";
import { Button } from "./ui/button";

/** How long the check stays after a copy. */
const COPIED_HOLD_MS = 1500;

/**
 * Copy, as on the Actions board: the icon swaps to a green check for 1.5 s.
 * No toast on success; a failure resets the control and raises one.
 */
export function CopyAction({
  label,
  onCopy,
  iconOnly = false,
  disabled = false,
  idleLabel = "Copy",
  pendingLabel,
  className,
  variant = "outline",
}: {
  className?: string | undefined;
  variant?: "ghost" | "outline" | "secondary";
  iconOnly?: boolean;
  disabled?: boolean;
  idleLabel?: string;
  pendingLabel?: string;
  label: string;
  onCopy: () => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    []
  );
  const copy = async () => {
    if (pendingLabel) {
      setPending(true);
      setCopied(false);
    }
    try {
      await onCopy();
    } catch (cause) {
      toast.error("Couldn't copy", {
        description:
          cause instanceof Error
            ? cause.message
            : "The browser blocked the clipboard. Select the text and copy it instead.",
      });
      return;
    } finally {
      if (pendingLabel) {
        setPending(false);
      }
    }
    if (timer.current) {
      clearTimeout(timer.current);
    }
    setCopied(true);
    timer.current = setTimeout(() => setCopied(false), COPIED_HOLD_MS);
  };
  const icon = copied ? (
    <Check aria-hidden="true" className="text-wz-green-2 stroke-[2.25]" />
  ) : (
    <Copy aria-hidden="true" />
  );
  const word = copied ? "Copied" : idleLabel;
  const status = pending ? pendingLabel : word;
  return (
    <Button
      aria-busy={pending || undefined}
      aria-label={label}
      className={cn(iconOnly ? "wz-tip" : "tabular-nums", className)}
      disabled={disabled || pending}
      onClick={copy}
      size={iconOnly ? "icon" : "sm"}
      type="button"
      variant={variant}
    >
      <span className="wz-swap gap-1.5" key={status}>
        {pending ? (
          <LoaderCircle aria-hidden="true" className="animate-spin" />
        ) : (
          icon
        )}
        {iconOnly ? null : <span>{status}</span>}
      </span>
      <span className="sr-only" role="status">
        {copied ? "Copied" : ""}
      </span>
    </Button>
  );
}
