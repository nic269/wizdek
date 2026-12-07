import type { Metadata } from "next";
import { AppShellLayout } from "../../app-shell-layout";
import { DatabaseView } from "../database-view";
import { requireConnectionAccess } from "./connection-access";

export const metadata: Metadata = { title: "Database connection" };

export default async function DatabaseConnectionPage({
  params,
}: {
  params: Promise<{ connectionId: string }>;
}) {
  const { connectionId } = await params;
  // Answers 404 for a connection the user can't see.
  await requireConnectionAccess(connectionId);

  return (
    <AppShellLayout width="full">
      <DatabaseView connectionId={connectionId} />
    </AppShellLayout>
  );
}
