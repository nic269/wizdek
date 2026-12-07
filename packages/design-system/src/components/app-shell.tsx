"use client";

import type { ComponentType, ReactNode } from "react";
import { useEffect, useState } from "react";
import {
  Ellipsis,
  Menu,
  PanelLeft,
  PanelLeftOpen,
  Plus,
  Search,
  X,
} from "../icons";
import { cn } from "../lib/cn";
import { BrandIcon, BrandLogo } from "./brand-logo";
import {
  Crumbs,
  ShellHeaderProvider,
  useShellHeaderState,
} from "./shell-header";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { Sheet, SheetContent, SheetTitle } from "./ui/sheet";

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

/** Status colours for dots in the sidebar, as on the canvas. */
export type AppShellTone =
  | "accent"
  | "amber"
  | "cyan"
  | "green"
  | "neutral"
  | "red";

/** A count or state beside a page, such as "2" stores to reconnect. */
export interface AppShellBadge {
  label: string;
  tone: "info" | "warning";
}

/** One destination of a section. */
export interface AppShellPage {
  badge?: AppShellBadge | null | undefined;
  href: string;
  icon: ReactNode;
  label: string;
}

/** An action in the "more" menu of a list item. */
export interface AppShellListAction {
  danger?: boolean | undefined;
  label: string;
  onSelect: () => void;
  /** Turns the row into a name field; submitting calls the item's `onRename`. */
  rename?: boolean | undefined;
}

/** A short type tag before the name, such as Q or M for a saved query. */
export interface AppShellListKind {
  label: string;
  tone: "accent" | "amber";
}

/** One entry of a section's contextual list, such as a store or a flow. */
export interface AppShellListItem {
  actions?: readonly AppShellListAction[] | undefined;
  /** Marks the entry the page is showing. */
  current?: boolean | undefined;
  dot?: AppShellTone | undefined;
  /** Lights the row for a moment, such as an entry just added. */
  flash?: boolean | undefined;
  href: string;
  id: string;
  kind?: AppShellListKind | undefined;
  meta?: string | undefined;
  name: string;
  /** Saves a new name; resolves false to keep the field open. */
  onRename?: ((name: string) => Promise<boolean>) | undefined;
  pulse?: boolean | undefined;
}

export interface AppShellListGroup {
  /**
   * Where a new entry is added, e.g. "/flows?new=1". The count gives way to
   * an add button while the group header is hovered or focused.
   */
  add?: { href: string; label: string } | undefined;
  /** Shows how many entries the group holds; off for fixed lists. */
  count?: boolean | undefined;
  items: readonly AppShellListItem[];
  label: string;
}

/** A tab of the sidebar: its pages and the list that belongs to it. */
export interface AppShellSection {
  dot?: AppShellTone | null | undefined;
  /** Shown in place of the list while it has no entries. */
  emptyNote?: string | undefined;
  groups?: readonly AppShellListGroup[] | undefined;
  icon: ReactNode;
  id: string;
  label: string;
  /** The list's name, used in the filter placeholder ("Filter stores…"). */
  listTitle?: string | undefined;
  pages: readonly AppShellPage[];
  pulse?: boolean | undefined;
}

/** Where the organization switcher and the account button are drawn. */
export type AppShellPlacement = "rail" | "sidebar";

export interface AppShellProps {
  /** The signed-in account button at the foot of the sidebar or rail. */
  account: (placement: AppShellPlacement) => ReactNode;
  brand: { meta: string; name: string };
  children: ReactNode;
  collapsed: boolean;
  currentPath: string;
  linkComponent: ComponentType<AppShellLinkProps>;
  onCollapsedChange: (collapsed: boolean) => void;
  onSearch: () => void;
  /** The organization switcher under the logo. */
  organization: (placement: AppShellPlacement) => ReactNode;
  sections: readonly AppShellSection[];
}

const TONE_COLOURS: Record<AppShellTone, string> = {
  accent: "var(--wz-accent)",
  amber: "var(--wz-amber)",
  cyan: "var(--wz-cyan)",
  green: "var(--wz-green)",
  neutral: "var(--wz-dim)",
  red: "var(--wz-red)",
};

const BADGE_CLASSES: Record<AppShellBadge["tone"], string> = {
  info: "text-wz-accent-3 bg-[color-mix(in_srgb,var(--wz-accent)_14%,transparent)]",
  warning:
    "text-wz-amber-2 bg-[color-mix(in_srgb,var(--wz-amber)_12%,transparent)]",
};

/** The ghost icon button of the canvas. */
export const SHELL_GHOST =
  "border border-transparent bg-transparent text-wz-fg-3 outline-none transition-colors hover:bg-wz-hover hover:text-wz-fg focus-visible:ring-2 focus-visible:ring-wz-accent";

/** A 40px button on the collapsed rail. */
export const RAIL_BUTTON =
  "wz-tipr relative grid size-10 flex-none place-items-center rounded-[10px] border-0 bg-transparent p-0 text-wz-fg-4 outline-none transition-colors hover:bg-wz-raised hover:text-wz-fg focus-visible:ring-2 focus-visible:ring-wz-accent [&_svg]:size-[18px] [&_svg]:stroke-[1.75]";

/** The pop-up surface of menus and the flyout. */
export const SHELL_POPUP =
  "wz-up gap-0.5 rounded-[12px] border border-wz-border bg-wz-surface p-1.5 text-wz-fg shadow-[0_24px_60px_-16px_color-mix(in_srgb,var(--wz-shadow)_70%,transparent)]";

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    Boolean(target.closest(".cm-editor, .graphiql-editor, .monaco-editor")));

/** The page whose href is the longest prefix of the path is current. */
const activeHrefOf = (sections: readonly AppShellSection[], path: string) =>
  sections
    .flatMap(({ pages }) => pages)
    .filter(
      ({ href }) =>
        path === href || (href !== "/" && path.startsWith(`${href}/`))
    )
    .reduce<string | undefined>(
      (longest, { href }) =>
        longest && longest.length >= href.length ? longest : href,
      undefined
    );

/** The Wizloft icon, drawn in the surrounding text colour. */
export const BrandMark = ({ size = 28 }: { size?: number }) => (
  <BrandIcon size={size} />
);

const Dot = ({
  className,
  pulse,
  tone,
}: {
  className?: string;
  pulse?: boolean | undefined;
  tone: AppShellTone;
}) => (
  <span
    aria-hidden="true"
    className={cn("rounded-full", pulse && "wz-pulse", className)}
    style={{ background: TONE_COLOURS[tone] }}
  />
);

const filterPlaceholder = (section: AppShellSection) =>
  `Filter ${(section.listTitle ?? section.label).toLowerCase()}…`;

const hasList = (section: AppShellSection) =>
  (section.groups ?? []).some(({ items }) => items.length > 0);

const FilterField = ({
  onChange,
  section,
  value,
}: {
  onChange: (value: string) => void;
  section: AppShellSection;
  value: string;
}) => (
  <label className="border-wz-border bg-wz-panel text-wz-fg-4 focus-within:border-wz-accent flex h-[34px] flex-none items-center gap-2 rounded-[8px] border px-2.5 focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--wz-accent)_18%,transparent)]">
    <Search aria-hidden="true" className="size-[15px] stroke-[1.75]" />
    <input
      aria-label={filterPlaceholder(section)}
      className="text-wz-fg placeholder:text-wz-fg-5 min-w-0 flex-1 border-0 bg-transparent text-[13px] outline-0"
      onChange={(event) => onChange(event.target.value)}
      placeholder={filterPlaceholder(section)}
      value={value}
    />
  </label>
);

const PageLinks = ({
  activeHref,
  linkComponent: Link,
  onNavigate,
  section,
}: {
  activeHref: string | undefined;
  linkComponent: ComponentType<AppShellLinkProps>;
  onNavigate?: (() => void) | undefined;
  section: AppShellSection;
}) => (
  <nav aria-label={section.label} className="flex flex-col gap-px">
    {section.pages.map((page) => {
      const active = page.href === activeHref;
      return (
        <Link
          aria-current={active ? "page" : undefined}
          className={cn(
            "focus-visible:ring-wz-accent flex h-8 items-center gap-2.5 rounded-[7px] pr-2 pl-2.5 text-[14px] outline-none focus-visible:ring-2 [&_svg]:size-4 [&_svg]:flex-none [&_svg]:stroke-[1.75]",
            active
              ? "bg-wz-hover text-wz-fg"
              : "text-wz-fg-3 hover:bg-wz-subtle hover:text-wz-fg"
          )}
          href={page.href}
          key={page.href}
          onClick={onNavigate}
        >
          {page.icon}
          <span className="min-w-0 flex-1 truncate">{page.label}</span>
          {page.badge ? (
            <span
              className={cn(
                "inline-flex h-[18px] items-center rounded-full px-1.5 text-[11px] font-medium tabular-nums",
                BADGE_CLASSES[page.badge.tone]
              )}
            >
              {page.badge.label}
            </span>
          ) : null}
        </Link>
      );
    })}
  </nav>
);

const ListItemActions = ({
  item,
  onRename,
}: {
  item: AppShellListItem;
  onRename: () => void;
}) => (
  <DropdownMenu>
    <DropdownMenuTrigger
      aria-label={`More actions for ${item.name}`}
      className="text-wz-fg-4 hover:bg-wz-active hover:text-wz-fg focus-visible:ring-wz-accent absolute top-1 right-1 grid size-[22px] place-items-center rounded-[6px] border-0 bg-transparent p-0 opacity-0 outline-none group-hover/li:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 data-popup-open:opacity-100"
    >
      <Ellipsis aria-hidden="true" className="size-3.5 stroke-2" />
    </DropdownMenuTrigger>
    <DropdownMenuContent
      align="end"
      className="bg-wz-raised border-wz-border w-[184px] rounded-[10px] border p-1 shadow-[0_16px_40px_color-mix(in_srgb,var(--wz-shadow)_50%,transparent)]"
      sideOffset={4}
    >
      {item.actions?.map((action) => (
        <DropdownMenuItem
          className={cn(
            "focus:bg-wz-active h-[30px] rounded-[7px] px-2.5 text-[13px]",
            action.danger ? "text-wz-red-2 focus:text-wz-red-2" : "text-wz-fg"
          )}
          key={action.label}
          onClick={action.rename ? onRename : action.onSelect}
        >
          {action.label}
        </DropdownMenuItem>
      ))}
    </DropdownMenuContent>
  </DropdownMenu>
);

const KIND_CLASSES: Record<AppShellListKind["tone"], string> = {
  accent:
    "text-wz-accent-3 bg-[color-mix(in_srgb,var(--wz-accent)_16%,transparent)]",
  amber:
    "text-wz-amber-2 bg-[color-mix(in_srgb,var(--wz-amber)_14%,transparent)]",
};

/** The row's name field while it is being renamed. */
const RenameRow = ({
  item,
  onDone,
}: {
  item: AppShellListItem;
  onDone: () => void;
}) => {
  const [name, setName] = useState(item.name);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const next = name.trim();
    if (!next || next === item.name) {
      onDone();
      return;
    }
    setBusy(true);
    const saved = await (item.onRename?.(next) ?? Promise.resolve(true));
    setBusy(false);
    if (saved) {
      onDone();
    }
  };
  return (
    <form
      className="flex min-w-0 flex-1 gap-1.5 py-0.5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <input
        aria-label="New name"
        autoFocus
        className="border-wz-border bg-wz-inset text-wz-fg focus-visible:border-wz-accent h-7 min-w-0 flex-1 rounded-[6px] border px-2 text-[13px] outline-0"
        disabled={busy}
        maxLength={120}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            onDone();
          }
        }}
        value={name}
      />
      <Button
        className="h-7 rounded-[6px] px-2.5 text-[12px]"
        disabled={busy}
        type="submit"
      >
        Rename
      </Button>
    </form>
  );
};

/** One entry of a list: dot or kind, name, meta, and a "more" menu on hover. */
const ListRow = ({
  item,
  linkComponent: Link,
  onNavigate,
}: {
  item: AppShellListItem;
  linkComponent: ComponentType<AppShellLinkProps>;
  onNavigate?: (() => void) | undefined;
}) => {
  const [renaming, setRenaming] = useState(false);
  const withActions = (item.actions?.length ?? 0) > 0;
  if (renaming) {
    return (
      <div className="relative flex min-h-[30px] items-center rounded-[7px]">
        <RenameRow item={item} onDone={() => setRenaming(false)} />
      </div>
    );
  }
  return (
    <div
      className={cn(
        "group/li relative flex min-h-[30px] items-center rounded-[7px] transition-colors duration-500",
        item.current && !item.flash && "bg-wz-raised text-wz-fg",
        item.flash &&
          "text-wz-fg bg-[color-mix(in_srgb,var(--wz-accent)_12%,transparent)]",
        !(item.current || item.flash) && "text-wz-fg-3 hover:bg-wz-subtle"
      )}
    >
      <Link
        aria-current={item.current ? "page" : undefined}
        className="focus-visible:ring-wz-accent flex h-[30px] min-w-0 flex-1 items-center gap-[9px] rounded-[7px] px-2.5 text-left text-[13px] text-inherit outline-none focus-visible:ring-2"
        href={item.href}
        onClick={onNavigate}
      >
        {item.kind ? (
          <span
            className={cn(
              "flex-none rounded-[4px] px-1 font-mono text-[10px] leading-[15px] font-semibold",
              KIND_CLASSES[item.kind.tone]
            )}
          >
            {item.kind.label}
          </span>
        ) : null}
        {item.dot ? (
          <Dot
            className="size-[7px] flex-none"
            pulse={item.pulse}
            tone={item.dot}
          />
        ) : null}
        <span className="min-w-0 flex-1 truncate">{item.name}</span>
        {item.meta ? (
          <span
            className={cn(
              "text-wz-fg-4 flex-none text-[11px]",
              withActions && "group-hover/li:invisible"
            )}
          >
            {item.meta}
          </span>
        ) : null}
      </Link>
      {withActions ? (
        <ListItemActions item={item} onRename={() => setRenaming(true)} />
      ) : null}
    </div>
  );
};

/** A group's label, with its count and, where entries can be added, an add button. */
const GroupHeader = ({
  group,
  linkComponent: Link,
  onNavigate,
}: {
  group: AppShellListGroup;
  linkComponent: ComponentType<AppShellLinkProps>;
  onNavigate?: (() => void) | undefined;
}) => {
  const count =
    group.count === false ? null : (
      <span
        className={cn(
          "tabular-nums",
          group.add &&
            "group-focus-within/head:hidden group-hover/head:hidden [@media(hover:none)]:hidden"
        )}
      >
        {group.items.length}
      </span>
    );
  return (
    <div className="group/head text-wz-fg-4 flex h-7 items-center justify-between pr-1 pl-2.5 text-[12px]">
      <span>{group.label}</span>
      <span className="flex items-center pr-1.5">
        {count}
        {group.add ? (
          <Link
            aria-label={group.add.label}
            className="wz-tip wz-tip-end text-wz-fg-3 hover:text-wz-fg hover:bg-wz-line-2 focus-visible:outline-wz-accent -mr-1.5 hidden size-6 place-items-center rounded-[6px] outline-none group-focus-within/head:grid group-hover/head:grid focus-visible:outline-2 [&_svg]:size-[14px] [@media(hover:none)]:grid"
            href={group.add.href}
            onClick={onNavigate}
          >
            <Plus aria-hidden="true" />
          </Link>
        ) : null}
      </span>
    </div>
  );
};

const ListGroups = ({
  filter,
  linkComponent: Link,
  onNavigate,
  section,
}: {
  filter: string;
  linkComponent: ComponentType<AppShellLinkProps>;
  onNavigate?: (() => void) | undefined;
  section: AppShellSection;
}) => {
  const query = filter.trim().toLowerCase();
  const groups = (section.groups ?? []).map((group) => ({
    ...group,
    shown: group.items.filter(
      ({ name }) => !query || name.toLowerCase().includes(query)
    ),
  }));
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  const shown = groups.reduce((sum, group) => sum + group.shown.length, 0);
  return (
    <>
      {groups.map((group) =>
        group.shown.length > 0 || (group.add && !query) ? (
          <div className="flex flex-col gap-px" key={group.label}>
            <GroupHeader
              group={group}
              linkComponent={Link}
              onNavigate={onNavigate}
            />
            {group.shown.map((item) => (
              <ListRow
                item={item}
                key={item.id}
                linkComponent={Link}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        ) : null
      )}
      {total === 0 && section.emptyNote ? (
        <span className="text-wz-fg-4 px-2.5 py-1.5 text-[12px]">
          {section.emptyNote}
        </span>
      ) : null}
      {total > 0 && shown === 0 ? (
        <span className="text-wz-fg-4 px-2.5 py-1.5 text-[12px]">
          Nothing matches.
        </span>
      ) : null}
    </>
  );
};

/** The body of a section: filter, pages and list. The sidebar adds a label. */
const SectionBody = ({
  activeHref,
  label,
  linkComponent,
  onNavigate,
  section,
}: {
  activeHref: string | undefined;
  label: boolean;
  linkComponent: ComponentType<AppShellLinkProps>;
  onNavigate?: (() => void) | undefined;
  section: AppShellSection;
}) => {
  const [filter, setFilter] = useState("");
  return (
    <>
      {hasList(section) ? (
        <FilterField onChange={setFilter} section={section} value={filter} />
      ) : null}
      {label ? (
        <div className="text-wz-fg-4 -mb-2 px-2.5 text-[12px]">
          {section.label}
        </div>
      ) : null}
      <PageLinks
        activeHref={activeHref}
        linkComponent={linkComponent}
        onNavigate={onNavigate}
        section={section}
      />
      <div
        className={cn(
          "flex flex-col gap-2",
          label && "min-h-0 flex-1 [scrollbar-width:thin] overflow-auto"
        )}
      >
        <ListGroups
          filter={filter}
          linkComponent={linkComponent}
          onNavigate={onNavigate}
          section={section}
        />
      </div>
    </>
  );
};

/** The six section tabs of the expanded sidebar. */
const SectionTabs = ({
  onPick,
  sections,
  selected,
}: {
  onPick: (id: string) => void;
  sections: readonly AppShellSection[];
  selected: string;
}) => (
  <div
    aria-label="Sections"
    className="border-wz-line-2 bg-wz-inset grid flex-none gap-0.5 rounded-[10px] border p-[3px]"
    role="tablist"
    style={{
      gridTemplateColumns: `repeat(${sections.length}, minmax(0, 1fr))`,
    }}
  >
    {sections.map((section) => {
      const isSelected = section.id === selected;
      return (
        <button
          aria-label={section.label}
          aria-selected={isSelected}
          className={cn(
            "wz-tipb focus-visible:ring-wz-accent grid h-[34px] place-items-center rounded-[7px] border-0 outline-none focus-visible:ring-2 [&_svg]:size-[17px] [&_svg]:stroke-[1.75]",
            isSelected
              ? "bg-wz-active text-wz-fg shadow-[inset_0_0_0_1px_var(--wz-border-2)]"
              : "text-wz-fg-4 hover:bg-wz-raised hover:text-wz-fg bg-transparent"
          )}
          key={section.id}
          onClick={() => onPick(section.id)}
          role="tab"
          type="button"
        >
          {section.icon}
          {section.dot ? (
            <Dot
              className="absolute top-1.5 right-2 size-1.5"
              pulse={section.pulse}
              tone={section.dot}
            />
          ) : null}
        </button>
      );
    })}
  </div>
);

/** The expanded sidebar, also used inside the mobile sheet. */
const SidebarPanel = ({
  activeHref,
  brand,
  linkComponent: Link,
  onNavigate,
  pageSection,
  props,
}: {
  activeHref: string | undefined;
  brand: AppShellProps["brand"];
  linkComponent: ComponentType<AppShellLinkProps>;
  onNavigate?: (() => void) | undefined;
  pageSection: string;
  props: AppShellProps;
}) => {
  const [selected, setSelected] = useState(pageSection);
  // Browsing a tab lasts until the page changes section.
  useEffect(() => setSelected(pageSection), [pageSection]);
  const section =
    props.sections.find(({ id }) => id === selected) ?? props.sections[0];
  const home = props.sections[0]?.pages[0];
  return (
    <>
      <Link
        aria-label={home ? `${brand.name}, go to ${home.label}` : brand.name}
        className="text-wz-fg focus-visible:ring-wz-accent flex flex-none flex-col items-start gap-1.5 rounded-[7px] px-2 pt-2.5 pb-0.5 outline-none focus-visible:ring-2"
        href={home?.href ?? "/"}
        onClick={onNavigate}
      >
        <BrandLogo height={17} />
        <span className="text-wz-fg-4 text-[12px]">{brand.meta}</span>
      </Link>
      {props.organization("sidebar")}
      <SectionTabs
        onPick={setSelected}
        sections={props.sections}
        selected={section?.id ?? ""}
      />
      {section ? (
        <SectionBody
          activeHref={activeHref}
          key={section.id}
          label
          linkComponent={Link}
          onNavigate={onNavigate}
          section={section}
        />
      ) : null}
      {props.account("sidebar")}
    </>
  );
};

/** A section icon on the rail, opening the section in a flyout. */
const RailSection = ({
  activeHref,
  current,
  linkComponent,
  onPin,
  section,
}: {
  activeHref: string | undefined;
  current: boolean;
  linkComponent: ComponentType<AppShellLinkProps>;
  onPin: () => void;
  section: AppShellSection;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        aria-label={section.label}
        className={cn(
          RAIL_BUTTON,
          current &&
            "bg-wz-hover text-wz-fg hover:bg-wz-hover shadow-[inset_0_0_0_1px_var(--wz-border)]",
          open && !current && "bg-wz-raised text-wz-fg"
        )}
      >
        {section.icon}
        {section.dot ? (
          <Dot
            className="absolute top-2 right-2 size-1.5 shadow-[0_0_0_2px_var(--wz-bg)]"
            pulse={section.pulse}
            tone={section.dot}
          />
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        alignOffset={-5}
        aria-label={section.label}
        className={cn(
          SHELL_POPUP,
          "max-h-[calc(100dvh-24px)] w-[276px] gap-2.5 overflow-auto rounded-[14px] p-2"
        )}
        side="right"
        sideOffset={11}
      >
        <div className="flex items-center gap-2 pt-0.5 pl-2.5">
          <span className="flex-1 text-[13px] font-semibold">
            {section.label}
          </span>
          <button
            aria-label="Keep sidebar open"
            className={cn(
              SHELL_GHOST,
              "wz-tipb grid size-7 place-items-center rounded-[7px] p-0"
            )}
            onClick={() => {
              setOpen(false);
              onPin();
            }}
            type="button"
          >
            <PanelLeftOpen
              aria-hidden="true"
              className="size-[15px] stroke-[1.75]"
            />
          </button>
        </div>
        <SectionBody
          activeHref={activeHref}
          label={false}
          linkComponent={linkComponent}
          onNavigate={() => setOpen(false)}
          section={section}
        />
      </PopoverContent>
    </Popover>
  );
};

/** The 64px rail: logo (expand on hover), organization, sections, search, account. */
const Rail = ({
  activeHref,
  brand,
  linkComponent,
  onExpand,
  pageSection,
  props,
}: {
  activeHref: string | undefined;
  brand: AppShellProps["brand"];
  linkComponent: ComponentType<AppShellLinkProps>;
  onExpand: () => void;
  pageSection: string;
  props: AppShellProps;
}) => (
  <div className="flex min-h-0 flex-1 flex-col items-center gap-1.5 pt-1.5">
    <button
      aria-keyshortcuts="Meta+B"
      aria-label="Expand sidebar · ⌘B"
      className={cn(RAIL_BUTTON, "group/logo text-wz-fg")}
      onClick={onExpand}
      type="button"
    >
      <span className="group-hover/logo:hidden group-focus-visible/logo:hidden">
        <BrandIcon label={brand.name} size={30} />
      </span>
      <PanelLeftOpen
        aria-hidden="true"
        className="hidden group-hover/logo:block group-focus-visible/logo:block"
      />
    </button>
    {props.organization("rail")}
    <span aria-hidden="true" className="bg-wz-active my-1 h-px w-6 flex-none" />
    <div
      aria-label="Sections"
      aria-orientation="vertical"
      className="flex flex-col gap-1"
      role="toolbar"
    >
      {props.sections.map((section) => (
        <RailSection
          activeHref={activeHref}
          current={section.id === pageSection}
          key={section.id}
          linkComponent={linkComponent}
          onPin={onExpand}
          section={section}
        />
      ))}
    </div>
    <span className="flex-1" />
    <button
      aria-keyshortcuts="Meta+K"
      aria-label="Search · ⌘K"
      className={RAIL_BUTTON}
      onClick={props.onSearch}
      type="button"
    >
      <Search aria-hidden="true" />
    </button>
    {props.account("rail")}
  </div>
);

/**
 * The product shell, as on the redesign canvas: an icon-tab sidebar (a 64px
 * rail with flyouts when collapsed) beside one panel that scrolls on its own
 * and carries the header. Under 820px the sidebar moves into a left sheet.
 */
export const AppShell = (props: AppShellProps) => {
  const {
    brand,
    children,
    collapsed,
    currentPath,
    linkComponent,
    onCollapsedChange,
    onSearch,
    sections,
  } = props;
  const [sheetOpen, setSheetOpen] = useState(false);
  const header = useShellHeaderState();
  const activeHref = activeHrefOf(sections, currentPath);
  const activeSection = sections.find(({ pages }) =>
    pages.some(({ href }) => href === activeHref)
  );
  const activePage = activeSection?.pages.find(
    ({ href }) => href === activeHref
  );
  const pageSection = activeSection?.id ?? sections[0]?.id ?? "";
  const pageTitle = activePage?.label ?? brand.name;
  const defaultCrumbs = [
    ...(activeSection && activeSection.pages.length > 1
      ? [{ label: activeSection.label }]
      : []),
    { label: pageTitle },
  ];
  const { risk } = header.override;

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

  const toggleLabel = collapsed
    ? "Expand sidebar · ⌘B"
    : "Collapse sidebar · ⌘B";

  return (
    <div className="bg-wz-bg text-wz-fg flex h-dvh flex-col overflow-hidden text-[14px] leading-[1.45] min-[820px]:flex-row min-[820px]:py-2 min-[820px]:pr-2">
      <a
        className="bg-wz-panel text-wz-fg sr-only z-50 rounded-lg px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
        href="#main-content"
      >
        Skip to content
      </a>

      <aside
        aria-label="Sidebar"
        className={cn(
          "hidden min-h-0 flex-none flex-col min-[820px]:flex",
          collapsed ? "w-16 py-1 pl-2.5" : "w-[248px] gap-3 px-3 py-1"
        )}
        data-collapsed={collapsed}
      >
        {collapsed ? (
          <Rail
            activeHref={activeHref}
            brand={brand}
            linkComponent={linkComponent}
            onExpand={() => onCollapsedChange(false)}
            pageSection={pageSection}
            props={props}
          />
        ) : (
          <SidebarPanel
            activeHref={activeHref}
            brand={brand}
            linkComponent={linkComponent}
            pageSection={pageSection}
            props={props}
          />
        )}
      </aside>

      <header className="flex h-[52px] flex-none items-center gap-2.5 px-3 min-[820px]:hidden">
        <button
          aria-label="Open navigation"
          className={cn(
            SHELL_GHOST,
            "grid size-9 place-items-center rounded-lg"
          )}
          onClick={() => setSheetOpen(true)}
          type="button"
        >
          <Menu aria-hidden="true" className="size-[18px]" />
        </button>
        <span className="text-wz-fg">
          <BrandMark size={26} />
        </span>
        <div className="flex-1 truncate text-[14px] font-semibold">
          {pageTitle}
        </div>
        <button
          aria-label="Search and commands"
          className={cn(
            SHELL_GHOST,
            "grid size-9 place-items-center rounded-lg"
          )}
          onClick={onSearch}
          type="button"
        >
          <Search aria-hidden="true" className="size-[17px]" />
        </button>
      </header>

      <Sheet onOpenChange={setSheetOpen} open={sheetOpen}>
        <SheetContent
          className="bg-wz-bg text-wz-fg flex w-[300px] flex-col gap-3 rounded-r-[20px] px-3 py-3"
          showCloseButton={false}
          side="left"
        >
          <SheetTitle className="sr-only">{brand.name}</SheetTitle>
          <button
            aria-label="Close navigation"
            className={cn(
              SHELL_GHOST,
              "absolute top-3 right-3 grid size-8 place-items-center rounded-lg"
            )}
            onClick={() => setSheetOpen(false)}
            type="button"
          >
            <X aria-hidden="true" className="size-[18px]" />
          </button>
          <SidebarPanel
            activeHref={activeHref}
            brand={brand}
            linkComponent={linkComponent}
            onNavigate={() => setSheetOpen(false)}
            pageSection={pageSection}
            props={props}
          />
        </SheetContent>
      </Sheet>

      <main
        className="flex min-h-0 min-w-0 flex-1 px-2 pb-2 min-[820px]:p-0"
        id="main-content"
      >
        <div
          className={cn(
            "border-wz-panel-edge bg-wz-panel text-wz-fg relative flex min-w-0 flex-1 flex-col overflow-auto rounded-[14px] border",
            risk === "production" &&
              "shadow-[0_0_0_1px_var(--prod-line),0_0_0_4px_var(--prod-soft),0_12px_32px_-18px_color-mix(in_srgb,var(--prod)_25%,transparent)]"
          )}
          data-risk={risk}
        >
          <ShellHeaderProvider value={header.slots}>
            <div className="bg-wz-panel sticky top-0 z-20 flex-none rounded-t-[14px]">
              <header
                className={cn(
                  "border-wz-line-1 flex min-h-[52px] flex-wrap items-center gap-x-2 gap-y-2 border-b px-3 py-1.5",
                  risk === "production" && "border-prod-line bg-prod-soft"
                )}
              >
                <button
                  aria-keyshortcuts="Meta+B"
                  aria-label={toggleLabel}
                  className={cn(
                    SHELL_GHOST,
                    "wz-tipb hidden size-8 flex-none place-items-center rounded-[6px] p-0 min-[820px]:grid"
                  )}
                  onClick={() => onCollapsedChange(!collapsed)}
                  type="button"
                >
                  <PanelLeft
                    aria-hidden="true"
                    className="size-4 stroke-[1.75]"
                  />
                </button>
                <span
                  aria-hidden="true"
                  className="bg-wz-border hidden h-4 w-px flex-none min-[820px]:block"
                />
                <div
                  className="flex min-w-0 flex-1 items-center gap-4 self-stretch pl-1"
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
