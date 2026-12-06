import { getCurrentSession } from "@repo/auth/session";
import { Page } from "@repo/design-system";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { WizdekShell } from "./shell/wizdek-shell";

interface AppShellLayoutProps {
  children: ReactNode;
  requiresOrganization?: boolean;
  signInCallback?: string;
  /**
   * `default` puts the page in the shared content column; `full` gives the
   * page the whole panel, for pages that lay out their own frame.
   */
  width?: "default" | "full";
}

export async function AppShellLayout({
  children,
  width = "default",
  requiresOrganization = true,
  signInCallback,
}: AppShellLayoutProps) {
  const session = await getCurrentSession(await headers());

  if (!session) {
    redirect(
      signInCallback
        ? `/sign-in?callbackUrl=${encodeURIComponent(signInCallback)}`
        : "/sign-in"
    );
  }

  return (
    <WizdekShell
      requiresOrganization={requiresOrganization}
      user={{
        email: session.user.email,
        id: session.user.id,
        name: session.user.name,
      }}
    >
      <Page width={width}>{children}</Page>
    </WizdekShell>
  );
}
