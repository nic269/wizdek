import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShellLayout } from "../../../app-shell-layout";
import { SqlConsole } from "../../sql-console";
import { requireConnectionAccess } from "../connection-access";

export const metadata: Metadata = { title: "SQL editor" };

export default async function DatabaseQueryPage({
  params,
}: {
  params: Promise<{ connectionId: string }>;
}) {
  const { connectionId } = await params;
  const { can, organizationId } = await requireConnectionAccess(connectionId);
  if (!(await can("query"))) {
    notFound();
  }
  return (
    <AppShellLayout width="full">
      <SqlConsole connectionId={connectionId} organizationId={organizationId} />
    </AppShellLayout>
  );
}
