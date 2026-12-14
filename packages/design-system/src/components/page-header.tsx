import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { ShellTitle } from "./app-shell";
import { ShellActions } from "./shell-header";

/** The content column every page shares: 1180px wide, centred. */
export const PAGE_COLUMN =
  "mx-auto flex w-full max-w-[1180px] flex-col px-4 pt-4 sm:px-6 sm:pt-6 xl:px-8 xl:pt-7";

/**
 * The scrolling content area of a page, with the shared column inside.
 * Pages with a floating dock pass `dock` so the last row clears it.
 */
export const PageFrame = ({
  children,
  className,
  dock = false,
}: {
  children: ReactNode;
  /** Sets the gap between sections; the column itself does not change. */
  className?: string | undefined;
  dock?: boolean | undefined;
}) => (
  <div className="min-h-0 min-w-0 flex-1 overflow-auto">
    <div
      className={cn(
        PAGE_COLUMN,
        "gap-5",
        dock ? "pb-[110px]" : "pb-7 sm:pb-10 xl:pb-16",
        className
      )}
    >
      {children}
    </div>
  </div>
);

/**
 * A page inside the shell. `default` puts the page in the shared column;
 * `full` gives it the whole panel, for the flow builder, the console, the
 * run trace and pages that lay out their own frame.
 */
export const Page = ({
  children,
  className,
  width = "default",
}: {
  children: ReactNode;
  className?: string | undefined;
  width?: "default" | "full" | undefined;
}) =>
  width === "full" ? (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      {children}
    </div>
  ) : (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageFrame className={className}>{children}</PageFrame>
    </div>
  );

/**
 * The title block at the top of a page: the h1 with optional tags beside
 * it, a description, extra notes, and the page's actions on the right.
 */
export const PageTitle = ({
  actions,
  adornment,
  children,
  className,
  description,
  title,
}: {
  actions?: ReactNode | undefined;
  /** Tags and status chips after the title. */
  adornment?: ReactNode | undefined;
  /** Notes under the description, such as a read-only explanation. */
  children?: ReactNode | undefined;
  className?: string | undefined;
  description?: ReactNode | undefined;
  title: ReactNode;
}) => (
  // On phones the title and its actions share one line and the description
  // gives way, as the title doubles as the page picker.
  <div
    className={cn(
      "flex flex-wrap items-end justify-between gap-4 max-sm:flex-nowrap max-sm:items-start max-sm:gap-3",
      className
    )}
  >
    <div className="flex max-w-[640px] min-w-0 flex-col gap-1.5 max-sm:flex-1">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <h1 className="m-0 text-[22px] font-semibold tracking-[-0.02em]">
          <ShellTitle>{title}</ShellTitle>
        </h1>
        {adornment}
      </div>
      {description ? (
        <p className="text-wz-fg-3 m-0 max-sm:hidden">{description}</p>
      ) : null}
      {children}
    </div>
    {actions ? (
      // Beside a title, buttons stay small on touch widths too (32px).
      <div className="flex flex-none items-center gap-2 max-sm:min-h-10 max-xl:[&_[data-slot=button]]:h-8 max-xl:[&_[data-slot=button]]:rounded-[8px] max-xl:[&_[data-slot=button]]:px-3 max-xl:[&_[data-slot=button]]:text-[13px]">
        {actions}
      </div>
    ) : null}
  </div>
);

/** Small caps label above a group. */
export const SectionLabel = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string | undefined;
}) => (
  <div
    className={cn(
      "text-faint font-(family-name:--label-font) leading-none font-medium tracking-(--label-tracking) text-(length:--label-size) [text-transform:var(--label-transform)]",
      className
    )}
  >
    {children}
  </div>
);

export const PageHeader = ({
  title,
  description,
  actions,
  aside,
  back,
  eyebrow,
  titleAdornment,
  size = "title",
  className,
}: {
  title: ReactNode;
  /** `display` gives a greeting extra space above its description. */
  size?: "display" | "title" | undefined;
  description?: ReactNode | undefined;
  actions?: ReactNode | undefined;
  /** Status content at the end of the title row; it stays in the page. */
  aside?: ReactNode | undefined;
  /** A back link shown above the title. */
  back?: ReactNode | undefined;
  /** A label above the title, such as the date on the dashboard. */
  eyebrow?: ReactNode | undefined;
  /** Tags and badges after the title. */
  titleAdornment?: ReactNode | undefined;
  className?: string | undefined;
}) => (
  <header className={cn("flex flex-wrap items-end gap-4", className)}>
    <div className="flex min-w-[min(100%,240px)] flex-1 flex-col">
      {back ? <div className="mb-2.5">{back}</div> : null}
      {eyebrow ? (
        <SectionLabel className={size === "display" ? "mb-1.5" : "mb-2"}>
          {eyebrow}
        </SectionLabel>
      ) : null}
      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
        <h1 className="text-foreground m-0 text-xl leading-7 font-semibold tracking-tight">
          {title}
        </h1>
        {titleAdornment}
      </div>
      {description ? (
        <p
          className={cn(
            "text-muted-foreground max-w-[640px] text-sm leading-normal text-pretty",
            size === "display" ? "mt-1.5" : "mt-1"
          )}
        >
          {description}
        </p>
      ) : null}
    </div>
    {aside ? <div className="flex flex-none items-center">{aside}</div> : null}
    {actions ? <ShellActions>{actions}</ShellActions> : null}
  </header>
);

/** A section heading with optional actions. */
export const SectionHeader = ({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode | undefined;
  actions?: ReactNode | undefined;
  className?: string | undefined;
}) => (
  <div className={cn("flex flex-wrap items-end gap-3", className)}>
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <h2 className="m-0 text-sm leading-[22px] font-semibold tracking-[-0.01em]">
        {title}
      </h2>
      {description ? (
        <p className="text-muted-foreground text-sm leading-normal">
          {description}
        </p>
      ) : null}
    </div>
    {actions ? (
      <div className="flex flex-none items-center gap-2">{actions}</div>
    ) : null}
  </div>
);
