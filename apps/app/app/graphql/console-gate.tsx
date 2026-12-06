"use client";

import { Button, Lock, ShellHeader, StateCard } from "@repo/design-system";
import Link from "next/link";
import { useActiveOrganization } from "../lib/active-organization";
import { usePermissions } from "../lib/permissions";
import { ConsoleLoader } from "./console-loader";

const CRUMBS = [{ label: "Shopify" }, { label: "GraphQL console" }];

/** The console needs `graphql:query`; without it a locked state says why. */
export function ConsoleGate({ userId }: { userId: string }) {
  const { organization } = useActiveOrganization();
  const { can, isLoading } = usePermissions();
  if (isLoading || !organization) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <ShellHeader crumbs={CRUMBS} />
        <p className="text-wz-fg-4 px-8 pt-10" role="status">
          Loading console…
        </p>
      </div>
    );
  }
  if (!can("graphql:query")) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <ShellHeader crumbs={CRUMBS} />
        <div className="mx-auto flex w-full max-w-[720px] flex-col px-8 pt-10">
          <StateCard
            actions={
              <Button
                nativeButton={false}
                render={<Link href="/settings/access" />}
                variant="secondary"
              >
                Open Access
              </Button>
            }
            icon={<Lock />}
            title="You can't run queries yet"
          >
            The console needs the graphql:query permission. Ask an Owner or
            Admin in {organization.name} to give your role access in
            Organization › Access.
          </StateCard>
        </div>
      </div>
    );
  }
  return <ConsoleLoader userId={userId} />;
}
