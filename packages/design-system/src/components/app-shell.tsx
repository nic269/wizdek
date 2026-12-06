"use client";

import type { ComponentType, ReactNode } from "react";
import { useEffect, useState } from "react";
import { ChevronDown, Menu, PanelLeft, Search, X } from "../icons";
import { cn } from "../lib/cn";
import { BrandIcon, BrandLogo } from "./brand-logo";
import {
  Crumbs,
  ShellHeaderProvider,
  useShellHeaderState,
} from "./shell-header";
import { Button } from "./ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { Sheet, SheetContent, SheetTitle } from "./ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

export interface AppShellLinkProps {
  "aria-current"?: "page" | undefined;
  "aria-label"?: string | undefined;
  children: ReactNode;
  className?: string | undefined;
  href: string;
  onClick?: (() => void) | undefined;
  onNavigate?: ((event: { preventDefault: () => void }) => void) | undefined;
  title?: string | undefined;
}

export interface AppShellIndicator {
  /** Text after the dot, such as "1" or "1 running". */
  label: string;
  /** Pulses the dot, for work in progress. */
  pulse?: boolean | undefined;
  tone: "warning" | "info";
}

export interface AppShellNavItem {
  children?: readonly AppShellNavItem[] | undefined;
  href: string;
  icon: ReactNode;
  indicator?: AppShellIndicator | null | undefined;
  label: string;
  nested?: boolean | undefined;
}

export interface AppShellNavGroup {
  /** The rail icon for a group of several items. */
  icon?: ReactNode | undefined;
  items: readonly AppShellNavItem[];
  /** The caps heading; an empty label draws no heading (Dashboard). */
  label: string;
}

export interface AppShellProps {
  /** The signed-in account button at the foot of the sidebar. */
  account: ReactNode;
  brand: { meta: string; name: string; version?: string | undefined };
  children: ReactNode;
  collapsed: boolean;
  currentPath: string;
  linkComponent: ComponentType<AppShellLinkProps>;
  navGroups: readonly AppShellNavGroup[];
  navigateTo: (href: string) => void;
  onCollapsedChange: (collapsed: boolean) => void;
  onSearch: () => void;
  /** The organization switcher at the foot of the sidebar. */
  organization: ReactNode;
}

const DOT_TONES = {
  info: "bg-(--status-info-dot)",
  warning: "bg-(--status-warning-dot)",
} as const;

const flattenedItems = (items: readonly AppShellNavItem[]): AppShellNavItem[] =>
  items.flatMap((item) => [
    item,
    ...flattenedItems(item.children ?? []).map((child) => ({
      ...child,
      nested: true,
    })),
  ]);

/** The nav item whose href is the longest prefix of the path is current. */
const activeHrefOf = (groups: readonly AppShellNavGroup[], path: string) =>
  groups
    .flatMap(({ items }) => flattenedItems(items))
    .filter(
      ({ href }) =>
        path === href || (href !== "/" && path.startsWith(`${href}/`))
    )
    .reduce<string | undefined>(
      (longest, { href }) =>
        longest && longest.length >= href.length ? longest : href,
      undefined
    );

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    Boolean(target.closest(".cm-editor, .graphiql-editor")));

/** The Wizloft icon, drawn in the surrounding text colour. */
export const BrandMark = ({ size = 28 }: { size?: number }) => (
  <BrandIcon size={size} />
);

const Indicator = ({ indicator }: { indicator: AppShellIndicator }) =>
  indicator.tone === "warning" ? (
    <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-(--status-warning-bg) px-[5px] text-xs leading-none font-semibold text-(--status-warning-fg) tabular-nums">
      {indicator.label}
    </span>
  ) : (
    <span className="text-sidebar-muted inline-flex items-center gap-1.5 text-xs leading-none tabular-nums">
      <span
        aria-hidden="true"
        className={cn(
          "size-[7px] rounded-full shadow-[0_0_0_3px_color-mix(in_srgb,var(--status-info-dot)_18%,transparent)]",
          DOT_TONES[indicator.tone],
          indicator.pulse && "animate-[wz-pulse_1.6s_ease_infinite]"
        )}
      />
      {indicator.label}
    </span>
  );

const KEY_CLASS =
  "inline-grid h-[18px] min-w-[18px] place-items-center rounded-[5px] bg-white/15 px-1 font-medium text-xs text-white/85";

const Keys = ({ keys }: { keys: readonly string[] }) => (
  <span className="ml-2 inline-flex gap-[3px]">
    {keys.map((key) => (
      <span className={KEY_CLASS} key={key}>
        {key}
      </span>
    ))}
  </span>
);

/** One destination in the expanded list. */
const NavLink = ({
  active,
  item,
  linkComponent: Link,
  mobile,
  onNavigate,
}: {
  active: boolean;
  item: AppShellNavItem;
  linkComponent: ComponentType<AppShellLinkProps>;
  mobile: boolean;
  onNavigate?: ((href: string) => void) | undefined;
}) => (
  <Link
    aria-current={active ? "page" : undefined}
    className={cn(
      "text-foreground-2 focus-visible:ring-sidebar-ring flex items-center gap-2.5 rounded-[7px] px-2 text-sm font-[450] transition-colors outline-none focus-visible:ring-2",
      mobile ? "h-11 rounded-lg px-2.5" : "h-8",
      item.nested && "border-sidebar-border ml-5 border-l pl-3",
      active
        ? "bg-sidebar-active text-foreground font-[550] shadow-(--sidebar-active-shadow)"
        : "hover:bg-sidebar-hover hover:text-foreground"
    )}
    href={item.href}
    onNavigate={
      onNavigate
        ? (event) => {
            event.preventDefault();
            onNavigate(item.href);
          }
        : undefined
    }
  >
    <span
      aria-hidden="true"
      className={cn(
        "grid w-4 shrink-0 place-items-center [&_svg]:size-4",
        mobile && "w-[17px] [&_svg]:size-[17px]",
        active ? "text-foreground" : "text-sidebar-muted"
      )}
    >
      {item.icon}
    </span>
    <span className="flex-1 truncate">{item.label}</span>
    {item.indicator ? <Indicator indicator={item.indicator} /> : null}
  </Link>
);

/** The expanded list: collapsible caps group headings over their items. */
const NavList = ({
  activeHref,
  groups,
  linkComponent: Link,
  mobile = false,
  onNavigate,
}: {
  activeHref: string | undefined;
  groups: readonly AppShellNavGroup[];
  linkComponent: ComponentType<AppShellLinkProps>;
  mobile?: boolean;
  onNavigate?: (href: string) => void;
}) => {
  const [closed, setClosed] = useState<readonly string[]>([]);
  const toggle = (label: string) =>
    setClosed((current) =>
      current.includes(label)
        ? current.filter((item) => item !== label)
        : [...current, label]
    );
  return (
    <nav
      aria-label="Main"
      className="flex min-h-0 flex-1 [scrollbar-width:none] flex-col gap-2.5 overflow-x-hidden overflow-y-auto"
    >
      {groups.map((group) => {
        const open = !closed.includes(group.label);
        return (
          <div className="flex flex-col gap-0.5" key={group.label || "home"}>
            {group.label ? (
              <button
                aria-expanded={open}
                className="text-faint hover:text-foreground focus-visible:ring-sidebar-ring flex h-7 w-full items-center gap-1.5 rounded-[7px] px-2 text-left text-xs leading-none font-semibold tracking-[0.06em] uppercase outline-none focus-visible:ring-2"
                onClick={() => toggle(group.label)}
                type="button"
              >
                <span className="flex-1 truncate">{group.label}</span>
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    "size-3 transition-transform",
                    !open && "-rotate-90"
                  )}
                />
              </button>
            ) : null}
            {open
              ? flattenedItems(group.items).map((item) => (
                  <NavLink
                    active={item.href === activeHref}
                    item={item}
                    key={item.href}
                    linkComponent={Link}
                    mobile={mobile}
                    onNavigate={onNavigate}
                  />
                ))
              : null}
          </div>
        );
      })}
    </nav>
  );
};

const RAIL_BUTTON =
  "relative grid size-10 place-items-center rounded-[10px] text-sidebar-muted outline-none transition-colors hover:bg-sidebar-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring data-popup-open:bg-sidebar-hover data-popup-open:text-foreground [&_svg]:size-4";
const RAIL_ACTIVE =
  "bg-sidebar-active text-foreground shadow-(--sidebar-active-shadow) hover:bg-sidebar-active";
const TIP_CLASS =
  "rounded-lg bg-flyout px-2.5 py-1.5 font-medium text-sm text-white shadow-popover [&>svg]:hidden [&_[data-slot=tooltip-arrow]]:hidden";

const RailDot = ({ tone }: { tone: AppShellIndicator["tone"] }) => (
  <span
    aria-hidden="true"
    className={cn(
      "border-sidebar absolute top-[7px] right-[7px] size-[7px] rounded-full border-[1.5px]",
      DOT_TONES[tone]
    )}
  />
);

/** A single item on the rail: an icon link with a dark tooltip. */
const RailItem = ({
  active,
  item,
  linkComponent: Link,
}: {
  active: boolean;
  item: AppShellNavItem;
  linkComponent: ComponentType<AppShellLinkProps>;
}) => {
  const label = item.indicator
    ? `${item.label} · ${item.indicator.label}`
    : item.label;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            aria-current={active ? "page" : undefined}
            aria-label={label}
            className={cn(RAIL_BUTTON, active && RAIL_ACTIVE)}
            href={item.href}
          >
            {item.icon}
            {item.indicator ? <RailDot tone={item.indicator.tone} /> : null}
          </Link>
        }
      />
      <TooltipContent className={TIP_CLASS} side="right" sideOffset={10}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
};

/** A group of several items on the rail: one icon that opens a dark flyout. */
const RailGroup = ({
  activeHref,
  group,
  linkComponent: Link,
}: {
  activeHref: string | undefined;
  group: AppShellNavGroup;
  linkComponent: ComponentType<AppShellLinkProps>;
}) => {
  const [open, setOpen] = useState(false);
  const items = flattenedItems(group.items);
  const active = items.some(({ href }) => href === activeHref);
  const indicator = items.find((item) => item.indicator)?.indicator;
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        aria-label={group.label}
        className={cn(RAIL_BUTTON, active && RAIL_ACTIVE)}
        closeDelay={120}
        delay={60}
        openOnHover
      >
        {group.icon ?? items[0]?.icon}
        {indicator ? <RailDot tone={indicator.tone} /> : null}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        alignOffset={-6}
        className="bg-flyout text-flyout-foreground w-[216px] gap-0.5 rounded-xl border-0 p-1.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06),0_18px_40px_-12px_rgba(0,0,0,0.45)]"
        side="right"
        sideOffset={10}
      >
        <div className="text-flyout-muted px-2 pt-1.5 pb-1 text-xs font-semibold tracking-[0.06em] uppercase">
          {group.label}
        </div>
        {items.map((item) => {
          const current = item.href === activeHref;
          return (
            <Link
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex h-8 items-center gap-2.5 rounded-lg px-2 text-sm font-[450] outline-none hover:bg-white/8 hover:text-white focus-visible:ring-2 focus-visible:ring-[#8fa4f0] [&_svg]:size-4",
                current
                  ? "bg-white/12 font-[550] text-white [&_svg]:text-white"
                  : "[&_svg]:text-flyout-muted"
              )}
              href={item.href}
              key={item.href}
              onClick={() => setOpen(false)}
            >
              {item.icon}
              <span className="flex-1 truncate">{item.label}</span>
              {item.indicator ? (
                <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#4a3810] px-[5px] text-xs font-semibold text-[#f2cf7a] tabular-nums">
                  {item.indicator.label}
                </span>
              ) : null}
            </Link>
          );
        })}
      </PopoverContent>
    </Popover>
  );
};

const RailRule = () => (
  <span aria-hidden="true" className="bg-input my-1.5 h-px w-5 flex-none" />
);

/** The 60px rail: icon logo and version, icons, flyouts for groups. */
const Rail = ({
  activeHref,
  brand,
  groups,
  linkComponent,
  onExpand,
  onSearch,
}: {
  activeHref: string | undefined;
  brand: AppShellProps["brand"];
  groups: readonly AppShellNavGroup[];
  linkComponent: ComponentType<AppShellLinkProps>;
  onExpand: () => void;
  onSearch: () => void;
}) => (
  <div className="flex min-h-0 flex-col items-center gap-1">
    <div className="group/logo relative grid size-10 flex-none place-items-center">
      <span className="text-brand-ink transition-opacity group-focus-within/logo:opacity-0 group-hover/logo:opacity-0">
        <BrandIcon label={brand.name} size={28} />
      </span>
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              aria-keyshortcuts="Meta+B"
              aria-label="Expand navigation"
              className="bg-card text-foreground focus-visible:ring-sidebar-ring absolute inset-0.5 grid place-items-center rounded-[10px] opacity-0 shadow-[0_0_0_1px_var(--input),0_1px_2px_rgba(22,23,26,0.06)] transition-opacity outline-none group-hover/logo:opacity-100 focus-visible:opacity-100 focus-visible:ring-2"
              onClick={onExpand}
              type="button"
            />
          }
        >
          <PanelLeft className="size-4" />
        </TooltipTrigger>
        <TooltipContent className={TIP_CLASS} side="right" sideOffset={10}>
          Expand navigation
          <Keys keys={["⌘", "B"]} />
        </TooltipContent>
      </Tooltip>
    </div>
    {brand.version ? (
      <span className="text-faint mb-2 text-xs leading-[14px] font-medium tabular-nums">
        {brand.version}
      </span>
    ) : null}

    <Tooltip>
      <TooltipTrigger
        render={
          <button
            aria-keyshortcuts="Meta+K"
            aria-label="Search and commands"
            className={RAIL_BUTTON}
            onClick={onSearch}
            type="button"
          />
        }
      >
        <Search />
      </TooltipTrigger>
      <TooltipContent className={TIP_CLASS} side="right" sideOffset={10}>
        Search
        <Keys keys={["⌘", "K"]} />
      </TooltipContent>
    </Tooltip>
    <RailRule />

    <nav aria-label="Main" className="flex flex-col items-center gap-1">
      {groups.map((group, index) => {
        const items = flattenedItems(group.items);
        const separated = index === groups.length - 1 && groups.length > 2;
        return (
          <div className="contents" key={group.label || "home"}>
            {separated ? <RailRule /> : null}
            {items.length > 1 ? (
              <RailGroup
                activeHref={activeHref}
                group={group}
                linkComponent={linkComponent}
              />
            ) : (
              items.map((item) => (
                <RailItem
                  active={item.href === activeHref}
                  item={item}
                  key={item.href}
                  linkComponent={linkComponent}
                />
              ))
            )}
          </div>
        );
      })}
    </nav>
  </div>
);

/**
 * The product shell: a 240px sidebar on the canvas (a 60px rail when
 * collapsed) beside one white panel that scrolls on its own and carries the
 * shell header. Under 820px the sidebar becomes a top bar with a left sheet.
 */
export const AppShell = ({
  account,
  brand,
  children,
  collapsed,
  currentPath,
  linkComponent,
  navGroups,
  navigateTo,
  onCollapsedChange,
  onSearch,
  organization,
}: AppShellProps) => {
  const [destination, setDestination] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const header = useShellHeaderState();
  const activeHref = activeHrefOf(navGroups, currentPath);
  const activeGroup = navGroups.find(({ items }) =>
    flattenedItems(items).some(({ href }) => href === activeHref)
  );
  const activeItem = activeGroup
    ? flattenedItems(activeGroup.items).find(({ href }) => href === activeHref)
    : undefined;
  const pageTitle = activeItem?.label ?? brand.name;
  const defaultCrumbs = [
    ...(activeGroup?.label ? [{ label: activeGroup.label }] : []),
    { label: pageTitle },
  ];
  const { risk } = header.override;
  const HomeLink = linkComponent;
  const home = navGroups[0]?.items[0];

  // ⌘B / Ctrl+B toggles the rail, except while typing.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "b" &&
        !isEditable(event.target)
      ) {
        event.preventDefault();
        onCollapsedChange(!collapsed);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [collapsed, onCollapsedChange]);

  return (
    <div className="bg-sidebar text-sidebar-foreground flex h-dvh flex-col overflow-hidden min-[820px]:flex-row">
      <a
        className="bg-card text-foreground sr-only z-50 rounded-lg px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
        href="#main-content"
      >
        Skip to content
      </a>

      <aside
        className={cn(
          "hidden flex-none flex-col overflow-hidden transition-[width] duration-200 ease-out min-[820px]:flex",
          collapsed
            ? "w-[60px] items-center px-2.5 pt-3 pb-3"
            : "w-[240px] gap-2.5 px-2.5 pt-3.5 pb-3"
        )}
        data-collapsed={collapsed}
      >
        {collapsed ? (
          <Rail
            activeHref={activeHref}
            brand={brand}
            groups={navGroups}
            linkComponent={linkComponent}
            onExpand={() => onCollapsedChange(false)}
            onSearch={onSearch}
          />
        ) : (
          <>
            <div className="flex items-center gap-2 px-1.5 pb-1.5">
              <HomeLink
                aria-label={
                  home ? `${brand.name}, go to ${home.label}` : brand.name
                }
                className="text-brand-ink focus-visible:ring-sidebar-ring flex min-w-0 flex-1 flex-col items-start gap-1.5 rounded-[7px] py-0.5 outline-none focus-visible:ring-2"
                href={home?.href ?? "/"}
              >
                <BrandLogo height={17} />
                <span className="text-faint text-xs leading-[14px] font-medium tabular-nums">
                  {brand.meta}
                </span>
              </HomeLink>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      aria-keyshortcuts="Meta+B"
                      aria-label="Collapse navigation"
                      className="text-sidebar-muted hover:bg-sidebar-hover hover:text-foreground focus-visible:ring-sidebar-ring grid size-7 place-items-center rounded-md outline-none focus-visible:ring-2"
                      onClick={() => onCollapsedChange(true)}
                      type="button"
                      variant="ghost"
                    />
                  }
                >
                  <PanelLeft className="size-4" />
                </TooltipTrigger>
                <TooltipContent
                  className={TIP_CLASS}
                  side="right"
                  sideOffset={8}
                >
                  Collapse navigation
                  <Keys keys={["⌘", "B"]} />
                </TooltipContent>
              </Tooltip>
            </div>

            <Button
              aria-keyshortcuts="Meta+K"
              aria-label="Search and commands"
              className="bg-sidebar-field text-faint hover:text-foreground focus-visible:ring-sidebar-ring mx-0.5 mb-1.5 flex h-8 items-center gap-2 rounded-[7px] px-2.5 text-sm shadow-[0_0_0_1px_var(--border)] outline-none focus-visible:ring-2"
              onClick={onSearch}
              type="button"
              variant="ghost"
            >
              <Search className="size-[14px] shrink-0" />
              <span className="flex-1 text-left">Search</span>
              <kbd className="bg-sunken text-muted-foreground rounded px-[5px] py-px text-xs leading-[14px] font-medium shadow-[0_0_0_1px_var(--border)]">
                ⌘K
              </kbd>
            </Button>

            <NavList
              activeHref={activeHref}
              groups={navGroups}
              linkComponent={linkComponent}
            />
          </>
        )}

        <div
          className={cn(
            "mt-auto flex flex-col gap-1 pt-3",
            collapsed && "w-10 items-center"
          )}
        >
          {organization}
          {account}
        </div>
      </aside>

      <header className="flex h-[52px] flex-none items-center gap-2.5 px-3 min-[820px]:hidden">
        <Button
          aria-label="Open navigation"
          className="text-sidebar-foreground grid size-9 place-items-center rounded-lg"
          onClick={() => setSheetOpen(true)}
          type="button"
          variant="ghost"
        >
          <Menu className="size-[18px]" />
        </Button>
        <span className="text-brand-ink">
          <BrandMark size={26} />
        </span>
        <div className="flex-1 truncate text-sm font-semibold">{pageTitle}</div>
        <Button
          aria-label="Search and commands"
          className="text-sidebar-foreground grid size-9 place-items-center rounded-lg"
          onClick={onSearch}
          type="button"
          variant="ghost"
        >
          <Search className="size-[17px]" />
        </Button>
      </header>

      <Sheet
        onOpenChange={setSheetOpen}
        onOpenChangeComplete={(open) => {
          if (!open && destination) {
            setDestination(null);
            navigateTo(destination);
          }
        }}
        open={sheetOpen}
      >
        <SheetContent
          className="bg-sidebar text-sidebar-foreground w-[300px] gap-3 rounded-r-[20px] px-3 py-4"
          showCloseButton={false}
          side="left"
        >
          <div className="text-brand-ink flex items-center gap-2 px-1.5">
            <BrandLogo height={17} />
            <SheetTitle className="sr-only">{brand.name}</SheetTitle>
            <span className="flex-1" />
            <Button
              aria-label="Close navigation"
              className="text-sidebar-muted grid size-8 place-items-center"
              onClick={() => setSheetOpen(false)}
              type="button"
              variant="ghost"
            >
              <X className="size-[18px]" />
            </Button>
          </div>
          <NavList
            activeHref={activeHref}
            groups={navGroups}
            linkComponent={linkComponent}
            mobile
            onNavigate={(href) => {
              setDestination(href);
              setSheetOpen(false);
            }}
          />
          <div className="flex flex-col gap-1">
            {organization}
            {account}
          </div>
        </SheetContent>
      </Sheet>

      <main
        className="flex min-h-0 min-w-0 flex-1 px-2 pb-2 min-[820px]:pt-2 min-[820px]:pl-0"
        id="main-content"
      >
        <div
          className={cn(
            "rounded-panel bg-card text-foreground shadow-panel relative flex min-w-0 flex-1 flex-col overflow-auto",
            risk === "production" &&
              "shadow-[0_0_0_1px_var(--prod-line),0_0_0_4px_var(--prod-soft),0_12px_32px_-18px_color-mix(in_srgb,var(--prod)_25%,transparent)]"
          )}
          data-risk={risk}
        >
          <ShellHeaderProvider value={header.slots}>
            <div className="bg-card sticky top-0 z-20 flex-none">
              <header
                className={cn(
                  "border-border flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-2 border-b py-2 pr-4 pl-5",
                  risk === "production" && "border-prod-line bg-prod-soft"
                )}
              >
                <div
                  className="flex min-w-0 flex-1 items-center gap-4 self-stretch"
                  ref={header.refs.setLead}
                >
                  {header.override.crumbs ? null : (
                    <Crumbs items={defaultCrumbs} />
                  )}
                </div>
                <div
                  className="flex flex-none flex-wrap items-center gap-2 empty:hidden"
                  ref={header.refs.setTrail}
                />
              </header>
              <div className="empty:hidden" ref={header.refs.setBelow} />
            </div>
            {children}
          </ShellHeaderProvider>
        </div>
      </main>
    </div>
  );
};
