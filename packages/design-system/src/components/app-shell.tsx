"use client";

import type { ComponentType, ReactNode } from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  DESKTOP,
  isAtLeast,
  TABLET,
  TABLET_WIDE,
  useMinWidth,
} from "../hooks/use-viewport";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  Ellipsis,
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
  /**
   * On phones the section is not a tab of the bottom bar: its pages sit in
   * the account sheet, behind the organization tile.
   */
  inAccountSheet?: boolean | undefined;
  label: string;
  /** The list's name, used in the filter placeholder ("Filter stores…"). */
  listTitle?: string | undefined;
  pages: readonly AppShellPage[];
  pulse?: boolean | undefined;
}

/**
 * Where the organization switcher and the account button are drawn: the
 * sidebar, a rail, or on phones the top bar tile (`bar`, its content only:
 * the shell makes it the button) and the account sheet it opens (`sheet`).
 */
export type AppShellPlacement = "bar" | "rail" | "sheet" | "sidebar";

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

/** A 40px button on the collapsed rail; 44px on the tablet rail. */
export const RAIL_BUTTON =
  "wz-tipr wz-railbtn relative grid size-10 flex-none place-items-center rounded-[10px] border-0 bg-transparent p-0 text-wz-fg-4 outline-none transition-colors hover:bg-wz-raised hover:text-wz-fg focus-visible:ring-2 focus-visible:ring-wz-accent [&_svg]:size-[18px] [&_svg]:stroke-[1.75]";

/** A picker as a page field on phones: 44px, its name above the value. */
export const PICKER_FIELD =
  "border-wz-line-2 bg-wz-panel text-wz-fg hover:bg-wz-active focus-visible:ring-wz-accent flex h-11 w-full min-w-0 items-center gap-2 rounded-[10px] border pr-2.5 pl-3 text-left outline-none focus-visible:ring-2";

/** The name and value inside a picker field. */
export const PickerFieldValue = ({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) => (
  <span className="flex min-w-0 flex-1 flex-col leading-tight">
    <span className="text-wz-fg-4 text-[11.5px]">{label}</span>
    <span className="flex min-w-0 items-center gap-1.5 text-[13.5px] font-medium">
      {children}
    </span>
  </span>
);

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

/** Closes the phone account sheet, for an entry inside it that navigates. */
const ShellSheetContext = createContext<() => void>(() => undefined);

/** Closes the account sheet the caller sits in; does nothing elsewhere. */
export const useCloseShellSheet = () => useContext(ShellSheetContext);

/** What the page title needs to offer the section's pages on phones. */
interface ShellNav {
  activeHref: string | undefined;
  currentPath: string;
  linkComponent: ComponentType<AppShellLinkProps>;
  section: AppShellSection | undefined;
}

const ShellNavContext = createContext<ShellNav | null>(null);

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
  <label className="border-wz-border bg-wz-panel text-wz-fg-4 focus-within:border-wz-accent flex h-[34px] flex-none items-center gap-2 rounded-[8px] border px-2.5 focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--wz-accent)_18%,transparent)] max-xl:h-10 max-xl:rounded-[9px]">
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
            "focus-visible:ring-wz-accent flex h-8 items-center gap-2.5 rounded-[7px] pr-2 pl-2.5 text-[14px] outline-none focus-visible:ring-2 max-xl:h-10 max-xl:rounded-[9px] [&_svg]:size-4 [&_svg]:flex-none [&_svg]:stroke-[1.75]",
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
      className="text-wz-fg-4 hover:bg-wz-active hover:text-wz-fg focus-visible:ring-wz-accent absolute top-1 right-1 grid size-[22px] place-items-center rounded-[6px] border-0 bg-transparent p-0 opacity-0 outline-none group-hover/li:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 data-popup-open:opacity-100 max-xl:top-1 max-xl:size-8 max-xl:rounded-[8px] [@media(hover:none)]:opacity-100"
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
        "group/li relative flex min-h-[30px] items-center rounded-[7px] transition-colors duration-500 max-xl:min-h-10",
        item.current && !item.flash && "bg-wz-raised text-wz-fg",
        item.flash &&
          "text-wz-fg bg-[color-mix(in_srgb,var(--wz-accent)_12%,transparent)]",
        !(item.current || item.flash) && "text-wz-fg-3 hover:bg-wz-subtle"
      )}
    >
      <Link
        aria-current={item.current ? "page" : undefined}
        className={cn(
          "focus-visible:ring-wz-accent flex h-[30px] min-w-0 flex-1 items-center gap-[9px] rounded-[7px] px-2.5 text-left text-[13px] text-inherit outline-none focus-visible:ring-2 max-xl:h-10",
          // Without hover the "more" button stays, so the meta moves aside.
          withActions && "[@media(hover:none)]:pr-11"
        )}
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
              withActions &&
                "group-hover/li:invisible [@media(hover:none)]:visible"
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

/** A status dot on a section icon, ringed so it stands off the icon. */
const SectionDot = ({
  className,
  section,
}: {
  className: string;
  section: AppShellSection;
}) =>
  section.dot ? (
    <Dot
      className={cn("shadow-[0_0_0_2px_var(--wz-bg)]", className)}
      pulse={section.pulse}
      tone={section.dot}
    />
  ) : null;

/**
 * A section on a rail, opening the section in a flyout. The desktop rail
 * shows the icon with a tooltip; the tablet rail (`labelled`) puts the label
 * under the icon, since touch has no tooltips.
 */
const RailSection = ({
  activeHref,
  current,
  labelled = false,
  linkComponent,
  onPin,
  section,
}: {
  activeHref: string | undefined;
  current: boolean;
  labelled?: boolean;
  linkComponent: ComponentType<AppShellLinkProps>;
  onPin: () => void;
  section: AppShellSection;
}) => {
  const [open, setOpen] = useState(false);
  const iconButton = labelled
    ? "size-10 rounded-[9px]"
    : "size-7 rounded-[7px]";
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        aria-label={labelled ? undefined : section.label}
        className={
          labelled
            ? cn(
                "focus-visible:ring-wz-accent flex h-[52px] w-[60px] flex-none flex-col items-center justify-center gap-[3px] rounded-[12px] border-0 p-0 text-[10px] leading-[1.2] outline-none focus-visible:ring-2 [&_svg]:size-5 [&_svg]:stroke-[1.75]",
                current || open
                  ? "bg-wz-raised text-wz-fg"
                  : "text-wz-fg-4 hover:bg-wz-raised hover:text-wz-fg bg-transparent"
              )
            : cn(
                RAIL_BUTTON,
                current &&
                  "bg-wz-hover text-wz-fg hover:bg-wz-hover shadow-[inset_0_0_0_1px_var(--wz-border)]",
                open && !current && "bg-wz-raised text-wz-fg"
              )
        }
      >
        {labelled ? (
          <>
            <span className="relative inline-flex">
              {section.icon}
              <SectionDot
                className="absolute -top-0.5 -right-[5px] size-[7px]"
                section={section}
              />
            </span>
            {section.label}
          </>
        ) : (
          <>
            {section.icon}
            <SectionDot
              className="absolute top-2 right-2 size-1.5"
              section={section}
            />
          </>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        alignOffset={labelled ? 0 : -5}
        aria-label={section.label}
        className={cn(
          SHELL_POPUP,
          "max-h-[calc(100dvh-24px)] gap-2.5 overflow-auto rounded-[14px] p-2",
          labelled ? "w-[300px]" : "w-[276px]"
        )}
        side="right"
        sideOffset={labelled ? 10 : 11}
      >
        <div className="flex items-center gap-1 pt-0.5 pl-2.5">
          <span className="flex-1 text-[13px] font-semibold">
            {section.label}
          </span>
          <button
            aria-label="Keep sidebar open"
            className={cn(
              SHELL_GHOST,
              "grid place-items-center p-0",
              labelled ? "" : "wz-tipb",
              iconButton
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
          {labelled ? (
            <button
              aria-label="Close"
              className={cn(
                SHELL_GHOST,
                "grid place-items-center p-0",
                iconButton
              )}
              onClick={() => setOpen(false)}
              type="button"
            >
              <X aria-hidden="true" className="size-4 stroke-[1.75]" />
            </button>
          ) : null}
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

/**
 * The tablet rail: 72px, a label under each section, the organization at
 * the top and the account at the foot. Search sits in the page header.
 */
const TabletRail = ({
  activeHref,
  className,
  linkComponent,
  onPin,
  pageSection,
  props,
}: {
  activeHref: string | undefined;
  className?: string | undefined;
  linkComponent: ComponentType<AppShellLinkProps>;
  onPin: () => void;
  pageSection: string;
  props: AppShellProps;
}) => (
  <nav
    aria-label="Sections"
    className={cn(
      "flex w-[72px] flex-none flex-col items-center gap-1 pt-0.5 [&_.wz-railbtn]:size-11 [&_.wz-railbtn]:rounded-[12px]",
      className
    )}
  >
    {props.organization("rail")}
    <span
      aria-hidden="true"
      className="bg-wz-line-2 mt-1 mb-1.5 h-px w-7 flex-none"
    />
    {props.sections.map((section) => (
      <RailSection
        activeHref={activeHref}
        current={section.id === pageSection}
        key={section.id}
        labelled
        linkComponent={linkComponent}
        onPin={onPin}
        section={section}
      />
    ))}
    <span className="flex-1" />
    {props.account("rail")}
  </nav>
);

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

/** The sections of the phone's bottom bar: all but those in the account sheet. */
const barSectionsOf = (sections: readonly AppShellSection[]) =>
  sections.filter(({ inAccountSheet, pages }) => !inAccountSheet && pages[0]);

/**
 * The phone's bottom bar: one tab per section, opening its first page. The
 * home indicator inset goes below the bar, so its content stays centred.
 */
const TabBar = ({
  linkComponent: Link,
  pageSection,
  sections,
}: {
  linkComponent: ComponentType<AppShellLinkProps>;
  pageSection: string;
  sections: readonly AppShellSection[];
}) => {
  const tabs = barSectionsOf(sections);
  return (
    <nav
      aria-label="Sections"
      className="bg-wz-bg border-wz-line-2 grid flex-none gap-1 border-t px-2 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] sm:hidden"
      data-tab-bar=""
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map((section) => {
        const current = section.id === pageSection;
        return (
          <Link
            aria-current={current ? "page" : undefined}
            className={cn(
              "focus-visible:ring-wz-accent flex h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-[12px] text-[11px] leading-[1.2] no-underline outline-none focus-visible:ring-2 [&_svg]:size-5 [&_svg]:stroke-[1.75]",
              current ? "bg-wz-active text-wz-fg font-medium" : "text-wz-fg-4"
            )}
            href={section.pages[0]?.href ?? "/"}
            key={section.id}
          >
            <span className="relative inline-flex">
              {section.icon}
              <SectionDot
                className="absolute -top-0.5 -right-[5px] size-[7px]"
                section={section}
              />
            </span>
            <span className="max-w-full truncate">{section.label}</span>
          </Link>
        );
      })}
    </nav>
  );
};

/**
 * The phone's account sheet: organizations, the pages of the sections that
 * live here (Organization), then the signed-in person, theme and sign out.
 */
const AccountSheet = ({
  activeHref,
  linkComponent: Link,
  onOpenChange,
  open,
  props,
}: {
  activeHref: string | undefined;
  linkComponent: ComponentType<AppShellLinkProps>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  props: AppShellProps;
}) => {
  const close = () => onOpenChange(false);
  const sheetSections = props.sections.filter(
    ({ inAccountSheet }) => inAccountSheet
  );
  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className="bg-wz-surface text-wz-fg flex max-h-[calc(100dvh-24px)] flex-col gap-0 overflow-auto rounded-t-[18px] px-2 pb-[calc(24px+env(safe-area-inset-bottom))] shadow-[0_-24px_60px_-20px_color-mix(in_srgb,var(--wz-shadow)_70%,transparent)]"
        showCloseButton={false}
        side="bottom"
      >
        <SheetTitle className="sr-only">Organization and account</SheetTitle>
        <span
          aria-hidden="true"
          className="bg-wz-fill mt-2 mb-2.5 h-1 w-9 flex-none self-center rounded-[2px]"
        />
        <ShellSheetContext.Provider value={close}>
          {props.organization("sheet")}
          {sheetSections.map((section) => (
            <nav
              aria-label={section.label}
              className="flex flex-col"
              key={section.id}
            >
              <span
                aria-hidden="true"
                className="bg-wz-active mx-1 my-1.5 h-px"
              />
              <span className="text-wz-fg-4 px-2.5 pt-0.5 pb-1 text-[12px]">
                {section.label}
              </span>
              {section.pages.map((page) => (
                <Link
                  aria-current={page.href === activeHref ? "page" : undefined}
                  className={cn(
                    "text-wz-fg hover:bg-wz-active focus-visible:bg-wz-active flex h-11 items-center gap-3 rounded-[10px] px-2.5 no-underline outline-none",
                    page.href === activeHref && "bg-wz-active"
                  )}
                  href={page.href}
                  key={page.href}
                  onClick={close}
                >
                  <span className="text-wz-fg-3 grid w-8 flex-none place-items-center [&_svg]:size-[18px] [&_svg]:stroke-[1.75]">
                    {page.icon}
                  </span>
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
                  <ChevronRight
                    aria-hidden="true"
                    className="text-wz-fg-5 size-4 flex-none stroke-[1.75]"
                  />
                </Link>
              ))}
            </nav>
          ))}
          <span aria-hidden="true" className="bg-wz-active mx-1 my-1.5 h-px" />
          {props.account("sheet")}
        </ShellSheetContext.Provider>
      </SheetContent>
    </Sheet>
  );
};

/**
 * A page's title. On phones, on a section's own page, it opens a menu of
 * the section's other pages, as the sidebar tabs do on wider screens.
 */
export const ShellTitle = ({ children }: { children: ReactNode }) => {
  const nav = useContext(ShellNavContext);
  const [open, setOpen] = useState(false);
  const section = nav?.section;
  const picker =
    nav &&
    section &&
    section.pages.length > 1 &&
    nav.activeHref !== undefined &&
    nav.currentPath === nav.activeHref;
  if (!picker) {
    return children;
  }
  return (
    <>
      <span className="max-sm:hidden">{children}</span>
      <Popover onOpenChange={setOpen} open={open}>
        <PopoverTrigger className="focus-visible:ring-wz-accent text-wz-fg inline-flex h-10 items-center gap-1.5 rounded-[8px] border-0 bg-transparent p-0 pr-1.5 text-inherit outline-none focus-visible:ring-2 sm:hidden">
          {children}
          <ChevronDown
            aria-hidden="true"
            className="text-wz-fg-4 size-[18px] flex-none stroke-[1.75]"
          />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          alignOffset={-4}
          aria-label={`${section.label} pages`}
          className={cn(
            SHELL_POPUP,
            "w-[248px] p-1.5 text-[14px] font-normal tracking-normal"
          )}
          sideOffset={4}
        >
          <span className="text-wz-fg-4 px-2.5 pt-1.5 pb-1 text-[12px]">
            {section.label}
          </span>
          {section.pages.map((page) => {
            const current = page.href === nav.activeHref;
            return (
              <nav.linkComponent
                aria-current={current ? "page" : undefined}
                className={cn(
                  "text-wz-fg hover:bg-wz-active focus-visible:bg-wz-active flex h-10 items-center gap-2.5 rounded-[8px] px-2.5 no-underline outline-none",
                  current && "font-medium"
                )}
                href={page.href}
                key={page.href}
                onClick={() => setOpen(false)}
              >
                <span className="text-wz-fg-3 inline-flex [&_svg]:size-4 [&_svg]:stroke-[1.75]">
                  {page.icon}
                </span>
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
                {current ? (
                  <Check
                    aria-hidden="true"
                    className="size-4 flex-none stroke-2"
                  />
                ) : null}
              </nav.linkComponent>
            );
          })}
        </PopoverContent>
      </Popover>
    </>
  );
};

/**
 * The product shell, as on the redesign canvas. Desktop (1280px and up): an
 * icon-tab sidebar, or a 64px rail with flyouts, beside one panel that
 * scrolls on its own and carries the header. Tablet (640–1279px): a 72px
 * labelled rail; the sidebar opens over the page, or beside it from 1024px.
 * Phone: a top bar with the organization tile, the panel, and a bottom bar.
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
  const [tabletOpen, setTabletOpen] = useState(false);
  const tablet = useMinWidth(TABLET);
  const tabletWide = useMinWidth(TABLET_WIDE);
  // Crossing the phone width closes what only one side has.
  useEffect(() => {
    if (tablet) {
      setSheetOpen(false);
    } else {
      setTabletOpen(false);
    }
  }, [tablet]);
  const desktop = useMinWidth(DESKTOP);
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

  // ⌘B toggles the desktop rail, and on tablets opens or closes the sidebar.
  const toggleSidebar = useCallback(() => {
    if (isAtLeast(DESKTOP)) {
      onCollapsedChange(!collapsed);
    } else if (isAtLeast(TABLET)) {
      setTabletOpen((open) => !open);
    }
  }, [collapsed, onCollapsedChange]);

  // ⌘B / Ctrl+B, except while typing.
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
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleSidebar]);

  const sidebarShown = desktop ? !collapsed : tabletOpen;
  const toggleLabel = desktop
    ? `${collapsed ? "Expand" : "Collapse"} sidebar · ⌘B`
    : `${tabletOpen ? "Close" : "Open"} sidebar`;
  // Beside the page from 1024px; over it, in a sheet, below that.
  const tabletPinned = tabletOpen && tabletWide && !desktop;
  // Sheets close with their width rather than hide, so they finish closing.
  const tabletOverlay = tabletOpen && tablet && !tabletWide;

  return (
    <div className="bg-wz-bg text-wz-fg flex h-dvh flex-col overflow-hidden text-[14px] leading-[1.45] sm:flex-row sm:py-2 sm:pr-2">
      <a
        className="bg-wz-panel text-wz-fg sr-only z-50 rounded-lg px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
        href="#main-content"
      >
        Skip to content
      </a>

      <aside
        aria-label="Sidebar"
        className={cn(
          "hidden min-h-0 flex-none flex-col xl:flex",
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

      {tabletPinned ? (
        <aside
          aria-label="Sidebar"
          className="hidden min-h-0 w-[248px] flex-none flex-col gap-3 px-3 py-1 lg:flex xl:hidden"
        >
          <SidebarPanel
            activeHref={activeHref}
            brand={brand}
            linkComponent={linkComponent}
            pageSection={pageSection}
            props={props}
          />
        </aside>
      ) : (
        <TabletRail
          activeHref={activeHref}
          className="hidden sm:flex xl:hidden"
          linkComponent={linkComponent}
          onPin={() => setTabletOpen(true)}
          pageSection={pageSection}
          props={props}
        />
      )}

      <Sheet onOpenChange={setTabletOpen} open={tabletOverlay}>
        <SheetContent
          className="bg-wz-bg text-wz-fg flex w-[280px] flex-col gap-3 rounded-r-[20px] px-3 py-3"
          showCloseButton={false}
          side="left"
        >
          <SheetTitle className="sr-only">{brand.name}</SheetTitle>
          <button
            aria-label="Close sidebar"
            className={cn(
              SHELL_GHOST,
              "absolute top-3 right-3 grid size-10 place-items-center rounded-[9px]"
            )}
            onClick={() => setTabletOpen(false)}
            type="button"
          >
            <X aria-hidden="true" className="size-[18px]" />
          </button>
          <SidebarPanel
            activeHref={activeHref}
            brand={brand}
            linkComponent={linkComponent}
            onNavigate={() => setTabletOpen(false)}
            pageSection={pageSection}
            props={props}
          />
        </SheetContent>
      </Sheet>

      <header className="bg-wz-bg border-wz-line-2 flex h-[52px] flex-none items-center gap-1 border-b pr-1.5 pl-2 sm:hidden">
        <button
          aria-haspopup="dialog"
          className="text-wz-fg hover:bg-wz-hover focus-visible:ring-wz-accent flex h-10 min-w-0 items-center gap-2.5 rounded-[10px] border-0 bg-transparent pr-2 pl-1 text-left outline-none focus-visible:ring-2"
          onClick={() => setSheetOpen(true)}
          type="button"
        >
          {props.organization("bar")}
          <ChevronsUpDown
            aria-hidden="true"
            className="text-wz-fg-4 size-[15px] flex-none stroke-[1.75]"
          />
        </button>
        <span className="flex-1" />
        <button
          aria-keyshortcuts="Meta+K"
          aria-label="Search"
          className={cn(
            SHELL_GHOST,
            "grid size-10 flex-none place-items-center rounded-[10px] p-0"
          )}
          onClick={onSearch}
          type="button"
        >
          <Search aria-hidden="true" className="size-5 stroke-[1.75]" />
        </button>
      </header>

      <AccountSheet
        activeHref={activeHref}
        linkComponent={linkComponent}
        onOpenChange={setSheetOpen}
        open={sheetOpen && !tablet}
        props={props}
      />

      <main className="flex min-h-0 min-w-0 flex-1" id="main-content">
        <div
          className={cn(
            "bg-wz-panel text-wz-fg sm:border-wz-panel-edge relative flex min-w-0 flex-1 flex-col overflow-auto sm:rounded-[14px] sm:border",
            risk === "production" &&
              "sm:shadow-[0_0_0_1px_var(--prod-line),0_0_0_4px_var(--prod-soft),0_12px_32px_-18px_color-mix(in_srgb,var(--prod)_25%,transparent)]"
          )}
          data-risk={risk}
        >
          <ShellNavContext.Provider
            value={{
              activeHref,
              currentPath,
              linkComponent,
              section: activeSection,
            }}
          >
            <ShellHeaderProvider value={header.slots}>
              <div className="bg-wz-panel sticky top-0 z-20 flex-none sm:rounded-t-[14px]">
                <header
                  className={cn(
                    "wz-shell-head border-wz-line-1 flex min-h-[52px] flex-wrap items-center gap-x-2 gap-y-2 border-b px-3 py-1.5",
                    risk === "production" && "border-prod-line bg-prod-soft"
                  )}
                >
                  <button
                    aria-expanded={desktop ? undefined : sidebarShown}
                    aria-keyshortcuts="Meta+B"
                    aria-label={toggleLabel}
                    className={cn(
                      SHELL_GHOST,
                      "wz-tipb hidden size-8 flex-none place-items-center rounded-[6px] p-0 max-xl:size-10 max-xl:rounded-[8px] sm:grid"
                    )}
                    onClick={toggleSidebar}
                    type="button"
                  >
                    <PanelLeft
                      aria-hidden="true"
                      className="size-4 stroke-[1.75] max-xl:size-[18px]"
                    />
                  </button>
                  <span
                    aria-hidden="true"
                    className="bg-wz-border hidden h-4 w-px flex-none sm:block"
                  />
                  <div
                    className="flex min-w-0 flex-1 items-center gap-4 self-stretch pl-1"
                    data-shell-lead=""
                    ref={header.refs.setLead}
                  >
                    {header.override.crumbs ? null : (
                      <span className="contents" data-default-crumbs="">
                        <Crumbs items={defaultCrumbs} />
                      </span>
                    )}
                  </div>
                  <div
                    className="flex flex-none flex-wrap items-center gap-2 empty:hidden"
                    data-shell-trail=""
                    ref={header.refs.setTrail}
                  />
                  <button
                    aria-keyshortcuts="Meta+K"
                    className="border-wz-border bg-wz-surface text-wz-fg-3 hover:bg-wz-hover hover:text-wz-fg focus-visible:ring-wz-accent hidden h-8 flex-none items-center gap-2 rounded-[8px] border px-3 outline-none focus-visible:ring-2 sm:inline-flex xl:hidden"
                    onClick={onSearch}
                    type="button"
                  >
                    <Search
                      aria-hidden="true"
                      className="size-4 stroke-[1.75]"
                    />
                    Search
                    <kbd className="border-wz-border text-wz-fg-4 rounded-[5px] border px-1.5 py-px font-[inherit] text-[11.5px]">
                      ⌘K
                    </kbd>
                  </button>
                </header>
                <div className="empty:hidden" ref={header.refs.setBelow} />
              </div>
              {children}
            </ShellHeaderProvider>
          </ShellNavContext.Provider>
        </div>
      </main>

      <TabBar
        linkComponent={linkComponent}
        pageSection={pageSection}
        sections={sections}
      />
    </div>
  );
};
