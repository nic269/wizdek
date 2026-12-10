"use client";

import type { ReactNode } from "react";
import { ChevronRight } from "../icons";
import { cn } from "../lib/cn";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";

/**
 * On phones a table becomes a list of cards, 8px apart. Each card is a row:
 * its name, then a line or two of detail, and a chevron when it opens.
 */
export const CardList = ({
  "aria-label": ariaLabel,
  children,
  className,
}: {
  "aria-label": string;
  children: ReactNode;
  className?: string | undefined;
}) => (
  // A region, as the table it replaces, holding the list of cards.
  <section aria-label={ariaLabel}>
    <ul className={cn("m-0 flex list-none flex-col gap-2 p-0", className)}>
      {children}
    </ul>
  </section>
);

/** One card; `selected` gives it the accent edge of a chosen row. */
export const ListCard = ({
  children,
  className,
  selected = false,
  ...props
}: {
  children: ReactNode;
  className?: string | undefined;
  selected?: boolean;
} & Omit<React.ComponentProps<"li">, "children" | "className">) => (
  <li
    className={cn(
      "border-wz-line-2 flex flex-col gap-2.5 rounded-[12px] border p-3 transition-colors",
      selected &&
        "border-[color-mix(in_srgb,var(--wz-accent)_55%,transparent)] bg-[color-mix(in_srgb,var(--wz-accent)_7%,transparent)]",
      className
    )}
    {...props}
  >
    {children}
  </li>
);

/** The quiet chevron at the end of a card that opens something. */
export const CardChevron = ({ className }: { className?: string }) => (
  <ChevronRight
    aria-hidden="true"
    className={cn("text-wz-fg-5 size-4 flex-none", className)}
  />
);

/** A card's checkbox in select mode, with a 40px touch area around it. */
export const CardCheck = ({
  checked,
  label,
  onToggle,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
}) => (
  <span className="-my-2.5 -mr-1.5 -ml-2.5 grid size-10 flex-none place-items-center">
    <Checkbox
      aria-label={label}
      checked={checked}
      className="size-5 rounded-[6px]"
      onCheckedChange={onToggle}
    />
  </span>
);

/**
 * The phone's way into choosing rows: "Select" starts select mode, then the
 * same button selects every row; the dock's clear button leaves it.
 */
export const SelectModeButton = ({
  onSelectAll,
  onStart,
  selecting,
}: {
  onSelectAll: () => void;
  onStart: () => void;
  selecting: boolean;
}) => (
  <Button
    className="flex-none"
    onClick={selecting ? onSelectAll : onStart}
    type="button"
    variant="secondary"
  >
    {selecting ? "Select all" : "Select"}
  </Button>
);
