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
        side === "left" ? "w-[280px] border-r" : "w-[340px] border-l"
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
          className="size-7 rounded-[7px]"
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
