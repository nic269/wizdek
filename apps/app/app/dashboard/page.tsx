import { getCurrentSession } from "@repo/auth/session";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { AppShellLayout } from "../app-shell-layout";
import { DashboardView } from "./dashboard-view";

const WHITESPACE = /\s+/;

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const session = await getCurrentSession(await headers());
  const firstName = session?.user.name.trim().split(WHITESPACE)[0] ?? "";

  return (
    <AppShellLayout width="full">
      <DashboardView firstName={firstName} />
    </AppShellLayout>
  );
}
