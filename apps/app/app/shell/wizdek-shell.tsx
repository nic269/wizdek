"use client";

import { appConfig } from "@repo/config";
import { AppShell, type AppShellLinkProps } from "@repo/design-system";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { useActiveOrganization } from "../lib/active-organization";
import { AccountMenu } from "./account-menu";
import { CommandPalette } from "./command-palette";
import { shellNavGroups } from "./nav";
import { NoOrganization } from "./no-organization";
import { OrganizationSwitcher } from "./organization-switcher";
import { useSidebarSections } from "./use-sidebar-sections";

const COLLAPSED_KEY = "wizdek.sidebar-collapsed";

const ShellLink = ({
  children,
  className,
  href,
  onClick,
  onNavigate,
  title,
  "aria-current": ariaCurrent,
  "aria-label": ariaLabel,
}: AppShellLinkProps) => (
  <Link
    aria-current={ariaCurrent}
    aria-label={ariaLabel}
    className={className}
    href={href}
    title={title}
    {...(onNavigate ? { onNavigate } : {})}
    {...(onClick ? { onClick } : {})}
  >
    {children}
  </Link>
);

const readCollapsed = () => {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
};

export function WizdekShell({
  children,
  user,
  requiresOrganization = true,
}: {
  children: ReactNode;
  requiresOrganization?: boolean;
  user: { email: string; id: string; name: string };
}) {
  const { isLoading, organization, organizations } = useActiveOrganization();
  const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const sections = useSidebarSections(user.id);
  const currentPath = usePathname();

  useEffect(() => setCollapsed(readCollapsed()), []);

  const handleCollapsedChange = useCallback((next: boolean) => {
    setCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
    } catch {
      // Without storage the choice lasts for this page only.
    }
  }, []);

  // Without an organization no page has anything to show yet.
  const noOrganization =
    requiresOrganization && !isLoading && organizations.length === 0;

  if (noOrganization) {
    return <NoOrganization email={user.email} />;
  }
  // Until the list loads, a blank page instead of the shell, which would
  // flash before the setup screen for someone without an organization.
  if (requiresOrganization && isLoading) {
    return <div aria-busy="true" className="bg-wz-bg min-h-screen" />;
  }

  return (
    <>
      <AppShell
        account={(placement) => (
          <AccountMenu
            email={user.email}
            name={user.name}
            placement={placement}
            role={organization?.role ?? "Member"}
          />
        )}
        brand={{
          meta: `${appConfig.shortName} · ${appConfig.versionLabel}`,
          name: appConfig.name,
        }}
        collapsed={collapsed}
        currentPath={currentPath}
        linkComponent={ShellLink}
        onCollapsedChange={handleCollapsedChange}
        onSearch={() => setSearchOpen(true)}
        organization={(placement) => (
          <OrganizationSwitcher placement={placement} />
        )}
        sections={sections}
      >
        {children}
      </AppShell>
      <CommandPalette
        navGroups={shellNavGroups}
        onOpenChange={setSearchOpen}
        open={searchOpen}
      />
    </>
  );
}
