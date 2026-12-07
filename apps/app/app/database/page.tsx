import type { Metadata } from "next";
import { AppShellLayout } from "../app-shell-layout";
import { DatabaseView } from "./database-view";

export const metadata: Metadata = { title: "Database" };

/** Opens the first connection, or offers to add one. */
export default function DatabasePage() {
  return (
    <AppShellLayout width="full">
      <DatabaseView connectionId={null} />
    </AppShellLayout>
  );
}
