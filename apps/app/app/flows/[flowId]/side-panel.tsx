"use client";

import { Button, cn, X } from "@repo/design-system";
import type { ReactNode } from "react";

/**
 * A panel beside the canvas: the palette on the left, step settings,
 * validation or version history on the right.
 */
export function SidePanel({
  children,
  footer,
  label,
  onClose,
  side,
  subtitle,
  testId,
  title,
}: {
  children: ReactNode;
  footer?: ReactNode;
  label: string;
  onClose: () => void;
  side: "left" | "right";
  subtitle: ReactNode;
  testId?: string;
  title: string;
}) {
  return (
    <aside
      aria-label={label}
      className={cn(
        "border-wz-line-1 bg-wz-panel flex min-h-0 flex-none flex-col",
        side === "left" ? "w-[280px] border-r" : "w-[340px] border-l",
        // Phones show it as a sheet from the bottom, over the outline.
        "max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-40 max-sm:max-h-[85dvh] max-sm:w-full max-sm:rounded-t-[18px] max-sm:border-x-0 max-sm:border-t max-sm:pb-[env(safe-area-inset-bottom)] max-sm:shadow-[0_-16px_40px_color-mix(in_srgb,var(--wz-shadow)_45%,transparent)]"
      )}
      data-testid={testId}
    >
      <div className="border-wz-line-1 flex items-center gap-2.5 border-b px-3.5 pt-3.5 pb-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold">{title}</span>
          <span className="text-wz-fg-4 truncate text-xs">{subtitle}</span>
        </div>
        <Button
          aria-label="Close panel"
          className="size-7 rounded-[7px] max-xl:size-10 max-xl:rounded-[10px]"
          onClick={onClose}
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <X />
        </Button>
      </div>
      {children}
      {footer ? (
        <div className="border-wz-line-1 border-t px-3.5 py-3">{footer}</div>
      ) : null}
    </aside>
  );
}
