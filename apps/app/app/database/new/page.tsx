import type { Metadata } from "next";
import { AppShellLayout } from "../../app-shell-layout";
import { DatabaseView } from "../database-view";

export const metadata: Metadata = { title: "Add a database connection" };

/** The Database page with the add-connection drawer already open. */
export default function NewDatabaseConnectionPage() {
  return (
    <AppShellLayout width="full">
      <DatabaseView connectionId={null} startAdding />
    </AppShellLayout>
  );
}
