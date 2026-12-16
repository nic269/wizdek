"use client";

import type { ReactNode } from "react";
import {
  createContext,
  Fragment,
  useContext,
  useLayoutEffect,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, TriangleAlert } from "../icons";
import { cn } from "../lib/cn";

export type ShellRisk = "production" | "staging" | undefined;

interface ShellHeaderSlots {
  below: HTMLElement | null;
  lead: HTMLElement | null;
  setOverride: (override: { crumbs: boolean; risk: ShellRisk }) => void;
  trail: HTMLElement | null;
}

const ShellHeaderContext = createContext<ShellHeaderSlots | null>(null);

export const ShellHeaderProvider = ShellHeaderContext.Provider;

export interface ShellCrumb {
  href?: string | undefined;
  label: ReactNode;
}

type CrumbLink = (props: {
  children: ReactNode;
  className?: string;
  href: string;
}) => ReactNode;

/**
 * Leading crumbs without a link only name the section, which the rail
 * already shows; below 1024px they give their room to the page names.
 */
const isGroup = (items: readonly ShellCrumb[], index: number) =>
  index < items.length - 1 &&
  items.slice(0, index + 1).every((item) => !item.href);

/** Whether every crumb before this one is a group, so its "/" leads. */
const groupsBefore = (items: readonly ShellCrumb[], index: number) =>
  index > 0 && isGroup(items, index - 1);

const CrumbItem = ({
  className,
  item,
  last,
  linkComponent: Link,
}: {
  className?: string | undefined;
  item: ShellCrumb;
  last: boolean;
  linkComponent?: CrumbLink | undefined;
}) => {
  if (last) {
    return (
      <span
        aria-current="page"
        className={cn("text-wz-fg truncate font-medium", className)}
      >
        {item.label}
      </span>
    );
  }
  if (!item.href) {
    return <span className={cn("truncate", className)}>{item.label}</span>;
  }
  // A 40px touch row below 1280px, without changing the header height.
  const linkClass = "truncate text-wz-fg-4 hover:text-wz-fg max-xl:py-2.5";
  return Link ? (
    <Link className={linkClass} href={item.href}>
      {item.label}
    </Link>
  ) : (
    <a className={linkClass} href={item.href}>
      {item.label}
    </a>
  );
};

/**
 * The breadcrumb the shell header shows: "Group / Page / Detail". Phones show
 * a back link to the nearest linked crumb and the current page; without one
 * they show nothing, since the page title names the page. Marked
 * `data-wide-only`, a part the phone header ignores when deciding to show.
 */
export const Crumbs = ({
  items,
  linkComponent: Link,
  phoneBack = true,
}: {
  items: readonly ShellCrumb[];
  linkComponent?: CrumbLink | undefined;
  /** Off where the page itself offers the way back or across. */
  phoneBack?: boolean | undefined;
}) => {
  const back = phoneBack
    ? items
        .slice(0, -1)
        .reverse()
        .find((item) => item.href)
    : undefined;
  const current = items.at(-1);
  return (
    <>
      <nav
        aria-label="Breadcrumb"
        className="text-wz-fg-4 flex min-w-0 items-center gap-2 text-[14px] max-sm:hidden"
        data-wide-only={back ? undefined : ""}
      >
        {items.map((item, index) => {
          const last = index === items.length - 1;
          const key = `${index}-${typeof item.label === "string" ? item.label : ""}`;
          const narrowOnly = groupsBefore(items, index);
          return (
            <Fragment key={key}>
              {index > 0 ? (
                <span
                  aria-hidden="true"
                  className={cn("text-wz-faint", narrowOnly && "max-lg:hidden")}
                >
                  /
                </span>
              ) : null}
              <CrumbItem
                className={isGroup(items, index) ? "max-lg:hidden" : undefined}
                item={item}
                last={last}
                linkComponent={Link}
              />
            </Fragment>
          );
        })}
      </nav>
      {back?.href && current ? (
        <PhoneBack
          href={back.href}
          label={back.label}
          linkComponent={Link}
          title={current.label}
        />
      ) : null}
    </>
  );
};

/** "‹ Detail" on phones: back to the parent page, then where you are. */
const PhoneBack = ({
  href,
  label,
  linkComponent: Link,
  title,
}: {
  href: string;
  label: ReactNode;
  linkComponent?: CrumbLink | undefined;
  title: ReactNode;
}) => {
  const name = typeof label === "string" ? label : "the list";
  const className =
    "text-wz-fg hover:bg-wz-hover focus-visible:ring-wz-accent -ml-2 grid size-10 flex-none place-items-center rounded-[10px] outline-none focus-visible:ring-2";
  const icon = (
    <ChevronLeft aria-hidden="true" className="size-5 stroke-[1.75]" />
  );
  return (
    <span className="flex min-w-0 flex-1 items-center gap-0.5 sm:hidden">
      {Link ? (
        <Link className={className} href={href}>
          {icon}
          <span className="sr-only">Back to {name}</span>
        </Link>
      ) : (
        <a className={className} href={href}>
          {icon}
          <span className="sr-only">Back to {name}</span>
        </a>
      )}
      <span className="min-w-0 truncate text-[15px] font-semibold">
        {title}
      </span>
    </span>
  );
};

/**
 * Puts page content into the shell header. The shell draws the bar; a page
 * fills the breadcrumb (or tabs), the context chip and its actions, and can
 * mark the target as production, which tints the header and rings the panel.
 */
export const ShellHeader = ({
  crumbs,
  lead,
  context,
  actions,
  below,
  risk,
  productionNote,
  linkComponent,
  phoneBack,
}: {
  /** Replaces the breadcrumb the shell derives from the navigation. */
  crumbs?: readonly ShellCrumb[] | undefined;
  /** Extra content after the breadcrumb, such as tabs inside the header. */
  lead?: ReactNode | undefined;
  /** The store, database or environment the page acts on. */
  context?: ReactNode | undefined;
  actions?: ReactNode | undefined;
  /** Content directly under the header bar, above the page. */
  below?: ReactNode | undefined;
  risk?: ShellRisk;
  /** The text of the production strip; shown when `risk` is production. */
  productionNote?: ReactNode | undefined;
  /** Phones show a back link to the nearest linked crumb unless this is off. */
  phoneBack?: boolean | undefined;
  linkComponent?:
    | ((props: {
        children: ReactNode;
        className?: string;
        href: string;
      }) => ReactNode)
    | undefined;
}) => {
  const slots = useContext(ShellHeaderContext);
  const hasCrumbs = Boolean(crumbs);
  const setOverride = slots?.setOverride;

  useLayoutEffect(() => {
    if (!setOverride) {
      return;
    }
    setOverride({ crumbs: hasCrumbs, risk });
    return () => setOverride({ crumbs: false, risk: undefined });
  }, [setOverride, hasCrumbs, risk]);

  const leadContent =
    crumbs || lead ? (
      <>
        {crumbs?.length ? (
          <Crumbs
            items={crumbs}
            linkComponent={linkComponent}
            phoneBack={phoneBack}
          />
        ) : null}
        {lead}
      </>
    ) : null;
  const trailContent =
    context || actions ? (
      <>
        {context}
        {actions}
      </>
    ) : null;
  const belowContent =
    risk === "production" || below ? (
      <>
        {risk === "production" ? (
          <ProductionStrip>{productionNote}</ProductionStrip>
        ) : null}
        {below}
      </>
    ) : null;

  // Outside the shell (tests, previews) the same bar renders in place.
  if (!slots) {
    return (
      <div className="flex-none">
        <header
          className={cn(
            "border-border flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-2 border-b py-2 pr-4 pl-5",
            risk === "production" && "border-prod-line bg-prod-soft"
          )}
        >
          <div className="flex min-w-0 flex-1 items-center gap-4 self-stretch">
            {leadContent}
          </div>
          {trailContent ? (
            <div className="flex flex-none flex-wrap items-center gap-2">
              {trailContent}
            </div>
          ) : null}
        </header>
        {belowContent}
      </div>
    );
  }

  return (
    <>
      {slots.lead && leadContent ? createPortal(leadContent, slots.lead) : null}
      {slots.trail && trailContent
        ? createPortal(trailContent, slots.trail)
        : null}
      {slots.below && belowContent
        ? createPortal(belowContent, slots.below)
        : null}
    </>
  );
};

/**
 * Page actions: inside the shell they move into the header bar, elsewhere
 * (tests, previews) they render in place.
 */
export const ShellActions = ({ children }: { children: ReactNode }) => {
  const slots = useContext(ShellHeaderContext);
  if (!slots) {
    return (
      <div className="flex flex-none flex-wrap items-center gap-2">
        {children}
      </div>
    );
  }
  return slots.trail ? createPortal(children, slots.trail) : null;
};

/** The band under a production header: what is at stake, in one line. */
export const ProductionStrip = ({
  children,
  className,
}: {
  children?: ReactNode | undefined;
  className?: string | undefined;
}) => (
  <div
    className={cn(
      "border-prod-line bg-prod-soft text-prod-ink flex items-center gap-2.5 border-b px-5 py-2 text-sm",
      className
    )}
    role="status"
  >
    <TriangleAlert aria-hidden="true" className="text-prod size-4 shrink-0" />
    <span className="min-w-0 flex-1">
      {children ?? "Production. Changes here affect live data."}
    </span>
  </div>
);

/** A small chip naming the target an action will affect. */
export const ContextChip = ({
  children,
  label,
  risk,
  className,
}: {
  children: ReactNode;
  /** A short caps key before the value, such as "Store". */
  label?: ReactNode | undefined;
  risk?: ShellRisk;
  className?: string | undefined;
}) => (
  <span
    className={cn(
      "bg-card inline-flex h-[30px] items-center gap-2 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap shadow-[0_0_0_1px_var(--input)]",
      risk === "production" &&
        "shadow-[0_0_0_1px_var(--prod-line),0_0_0_3px_var(--prod-soft)]",
      risk === "staging" && "shadow-[0_0_0_1px_var(--stg-line)]",
      className
    )}
  >
    {label ? (
      <span className="text-faint text-xs tracking-[0.05em] uppercase">
        {label}
      </span>
    ) : null}
    {children}
  </span>
);

/** Shell state for the header slots, used by AppShell. */
export const useShellHeaderState = () => {
  const [lead, setLead] = useState<HTMLElement | null>(null);
  const [trail, setTrail] = useState<HTMLElement | null>(null);
  const [below, setBelow] = useState<HTMLElement | null>(null);
  const [override, setOverride] = useState<{
    crumbs: boolean;
    risk: ShellRisk;
  }>({ crumbs: false, risk: undefined });
  return {
    override,
    refs: { setBelow, setLead, setTrail },
    slots: { below, lead, setOverride, trail },
  };
};
