import { dashboardNavGroups } from "@repo/config";
import {
  type AppShellSection,
  type AppShellTone,
  Braces,
  Building2,
  Database,
  LayoutGrid,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  SquareCode,
  Store,
  Tag,
  Users,
  Warehouse,
  Workflow,
} from "@repo/design-system";
import type { ReactNode } from "react";

export interface ShellNavItem {
  children?: ShellNavItem[] | undefined;
  href: string;
  icon: ReactNode;
  label: string;
}

export interface ShellNavGroup {
  icon?: ReactNode | undefined;
  items: ShellNavItem[];
  label: string;
}

/** One icon per destination. */
const ICONS: Record<string, ReactNode> = {
  "/dashboard": <LayoutGrid />,
  "/database": <Database />,
  "/flows": <Workflow />,
  "/functions": <SquareCode />,
  "/graphql": <Braces />,
  "/settings": <SlidersHorizontal />,
  "/settings/access": <ShieldCheck />,
  "/settings/members": <Users />,
  "/shopify/metafields": <Tag />,
  "/stores": <Store />,
  "/works/oms-management": <Warehouse />,
};

/** The sidebar tab of each group: its id, name and icon. */
const SECTIONS: Record<string, { icon: ReactNode; id: string; label: string }> =
  {
    "": { icon: <LayoutGrid />, id: "home", label: "Home" },
    Automation: { icon: <Workflow />, id: "automation", label: "Automation" },
    Data: { icon: <Database />, id: "data", label: "Data" },
    Organization: {
      icon: <Building2 />,
      id: "organization",
      label: "Organization",
    },
    Shopify: { icon: <ShoppingBag />, id: "shopify", label: "Shopify" },
    Works: { icon: <Warehouse />, id: "works", label: "Works" },
  };

const withIcons = (
  item: (typeof dashboardNavGroups)[number]["items"][number]
): ShellNavItem => ({
  ...item,
  children: item.children?.map(withIcons),
  icon: ICONS[item.href] ?? <LayoutGrid />,
});

/** The navigation as groups of pages, for the command palette. */
export const shellNavGroups: ShellNavGroup[] = dashboardNavGroups.map(
  (group) => ({
    icon: SECTIONS[group.label]?.icon,
    items: group.items.map(withIcons),
    label: group.label,
  })
);

const flatten = (items: readonly ShellNavItem[]): ShellNavItem[] =>
  items.flatMap((item) => [item, ...flatten(item.children ?? [])]);

/** What each section adds to its pages: badges, a status dot and its list. */
export interface SectionExtras {
  badges?: Record<string, AppShellSection["pages"][number]["badge"]>;
  dot?: AppShellTone | null;
  emptyNote?: string | undefined;
  groups?: AppShellSection["groups"];
  listTitle?: string;
  pulse?: boolean;
}

/** The sidebar tabs, one per navigation group, with their extras by id. */
export const shellSections = (
  extras: Record<string, SectionExtras>
): AppShellSection[] =>
  shellNavGroups.map((group) => {
    const section = SECTIONS[group.label] ?? {
      icon: group.icon,
      id: group.label.toLowerCase(),
      label: group.label,
    };
    const extra = extras[section.id] ?? {};
    return {
      dot: extra.dot ?? null,
      groups: extra.groups,
      icon: section.icon,
      id: section.id,
      // On phones the organization's pages sit in the account sheet.
      inAccountSheet: section.id === "organization",
      label: section.label,
      emptyNote: extra.emptyNote,
      listTitle: extra.listTitle,
      pages: flatten(group.items).map((item) => ({
        badge: extra.badges?.[item.href] ?? null,
        href: item.href,
        icon: item.icon,
        label: item.label,
      })),
      pulse: extra.pulse ?? false,
    };
  });

/** "Prod", "Stg" or "Dev", as the sidebar lists show an environment. */
export const environmentShort = (environment: "DEV" | "PROD" | "STAGING") =>
  ({ DEV: "Dev", PROD: "Prod", STAGING: "Stg" })[environment];
