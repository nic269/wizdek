import { getCurrentSession } from "@repo/auth/session";
import { authFeatureConfig } from "@repo/config";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AppShellLayout } from "../../app-shell-layout";
import { OrganizationHeader } from "../organization-header";
import { MembersPanel } from "./members-panel";

export const metadata: Metadata = { title: "Members" };

export default async function MembersPage() {
  if (!authFeatureConfig.organizationInvitations) {
    notFound();
  }
  const session = await getCurrentSession(await headers());
  if (!session) {
    redirect("/sign-in");
  }

  return (
    <AppShellLayout>
      <OrganizationHeader
        membersEnabled={authFeatureConfig.organizationInvitations}
        tab="members"
      />
      <MembersPanel currentUserId={session.user.id} />
    </AppShellLayout>
  );
}
