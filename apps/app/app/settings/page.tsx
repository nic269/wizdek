import { getCurrentSession } from "@repo/auth/session";
import { authFeatureConfig } from "@repo/config";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppShellLayout } from "../app-shell-layout";
import { GeneralSettings } from "./general-settings";
import { OrganizationHeader } from "./organization-header";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const session = await getCurrentSession(await headers());
  if (!session) {
    redirect("/sign-in");
  }

  return (
    <AppShellLayout>
      <OrganizationHeader
        membersEnabled={authFeatureConfig.organizationInvitations}
        tab="settings"
      />
      <GeneralSettings
        user={{
          email: session.user.email,
          emailVerified: session.user.emailVerified,
          name: session.user.name,
        }}
      />
    </AppShellLayout>
  );
}
