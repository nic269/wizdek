import { cn } from "@repo/design-system";
import type { CSSProperties, ReactNode } from "react";
import { formatDate } from "../lib/format";

/** A panel on the Organization pages. */
export const SettingsCard = ({
  children,
  className,
  danger = false,
  labelledBy,
}: {
  children: ReactNode;
  className?: string | undefined;
  /** A red edge, for the delete section. */
  danger?: boolean | undefined;
  labelledBy?: string | undefined;
}) => (
  <section
    aria-labelledby={labelledBy}
    className={cn(
      "bg-wz-panel border-wz-line-2 rounded-[12px] border",
      danger && "border-[color-mix(in_srgb,var(--wz-red)_20%,transparent)]",
      className
    )}
  >
    {children}
  </section>
);

/** A card's title and the line under it. */
export const CardHeading = ({
  description,
  id,
  title,
}: {
  description?: ReactNode;
  id?: string | undefined;
  title: ReactNode;
}) => (
  <div className="flex min-w-0 flex-col gap-1">
    <h2 className="m-0 text-[15px] font-semibold" id={id}>
      {title}
    </h2>
    {description ? (
      <p className="text-wz-fg-3 m-0 text-[13px]">{description}</p>
    ) : null}
  </div>
);

/** A labelled value that can't be edited here, in a sunken box. */
export const ReadOnlyField = ({
  children,
  className,
  label,
}: {
  children: ReactNode;
  className?: string | undefined;
  label: string;
}) => (
  <div className="flex min-w-0 flex-col gap-1.5">
    <span className="text-[13px] font-medium">{label}</span>
    <div
      className={cn(
        "bg-wz-subtle border-wz-line-2 text-wz-fg-2 flex h-9 min-w-0 items-center gap-2 rounded-[8px] border px-2.5 text-[13px]",
        className
      )}
    >
      {children}
    </div>
  </div>
);

/** A small rounded label: You, Owner, System, Custom, a status. */
export const Pill = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string | undefined;
}) => (
  <span
    className={cn(
      "bg-wz-raised text-wz-fg-3 inline-flex h-5 items-center gap-[5px] rounded-full px-[7px] text-[11px] font-medium whitespace-nowrap [&_svg]:size-[11px]",
      className
    )}
  >
    {children}
  </span>
);

/** The error under a field. */
export const FieldError = ({ children }: { children: ReactNode }) => (
  <span className="text-wz-red-3 text-[12.5px]" role="alert">
    {children}
  </span>
);

/** The grey header row above a card's rows. */
/**
 * The grid columns of a table, and of its phone layout when it has one: the
 * phone keeps fewer columns and the rows hide the other cells.
 */
export const gridColumns = (columns: string, phone: string | undefined) =>
  ({
    "--cols": columns,
    "--cols-phone": phone ?? columns,
  }) as CSSProperties;

export const GRID = "grid grid-cols-(--cols) max-sm:grid-cols-(--cols-phone)";

export const TableHead = ({
  columns,
  labels,
  phone,
  phoneHidden = [],
}: {
  columns: string;
  labels: readonly string[];
  /** Columns on phones; list in `phoneHidden` the labels they drop. */
  phone?: string;
  phoneHidden?: readonly number[];
}) => (
  <div
    aria-hidden="true"
    className={cn(GRID, "text-wz-fg-4 gap-3 px-4 pb-2 text-[12px]")}
    style={gridColumns(columns, phone)}
  >
    {labels.map((label, index) => (
      <span
        className={phoneHidden.includes(index) ? "max-sm:hidden" : undefined}
        // biome-ignore lint/suspicious/noArrayIndexKey: labels repeat as empty strings
        key={index}
      >
        {label}
      </span>
    ))}
  </div>
);

/** A row of a card's list. */
export const TableRow = ({
  children,
  className,
  columns,
  phone,
}: {
  children: ReactNode;
  className?: string | undefined;
  columns: string;
  /** Columns on phones; cells they drop carry `max-sm:hidden`. */
  phone?: string;
}) => (
  <div
    className={cn(
      GRID,
      "border-wz-line-1 hover:bg-wz-subtle items-center gap-3 border-t px-4",
      className
    )}
    style={gridColumns(columns, phone)}
  >
    {children}
  </div>
);

/** "3 Mar 2025". */
export const formatDay = (value: Date | string) => formatDate(value);
