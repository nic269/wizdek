"use client";

import { NavTabs, PageTitle, ShellHeader } from "@repo/design-system";
import Link from "next/link";
import { useActiveOrganization } from "../lib/active-organization";

export type OrganizationTab = "settings" | "members" | "access";

const PAGES: Record<
  OrganizationTab,
  { description: string; href: string; label: string }
> = {
  access: {
    description: "Roles, and a record of every sensitive action.",
    href: "/settings/access",
    label: "Access",
  },
  members: {
    description: "Invite people and choose what each person can do.",
    href: "/settings/members",
    label: "Members",
  },
  settings: {
    description: "Your profile and how this organization is set up.",
    href: "/settings",
    label: "Settings",
  },
};

/**
 * The breadcrumb, title and section tabs shared by Settings, Members and
 * Access. Members is left out where invitations are turned off.
 */
export function OrganizationHeader({
  membersEnabled,
  tab,
}: {
  membersEnabled: boolean;
  tab: OrganizationTab;
}) {
  const { organization } = useActiveOrganization();
  const page = PAGES[tab];
  const tabs = (["settings", "members", "access"] as const)
    .filter((key) => key !== "members" || membersEnabled)
    .map((key) => ({
      count:
        key === "members" && organization
          ? organization.memberCount
          : undefined,
      current: key === tab,
      href: PAGES[key].href,
      key,
      label: PAGES[key].label,
    }));
  return (
    <>
      <ShellHeader
        crumbs={[
          { label: "Organization" },
          ...(organization ? [{ label: organization.name }] : []),
          { label: page.label },
        ]}
      />
      <PageTitle description={page.description} title={page.label} />
      <NavTabs
        aria-label="Organization sections"
        linkComponent={Link}
        tabs={tabs}
      />
    </>
  );
}
