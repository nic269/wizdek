"use client";

import {
  Button,
  EmptyState,
  Lock,
  Plus,
  SegmentedControl,
  SkeletonRows,
} from "@repo/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useActiveOrganization } from "../../lib/active-organization";
import { usePermissions } from "../../lib/permissions";
import { peopleKeys, useRoles } from "../people";
import { sortRoles } from "./access-model";
import { AuditView } from "./audit-view";
import { RoleDrawer, type RoleTarget } from "./role-drawer";
import { RolesView } from "./roles-view";

type AccessView = "roles" | "audit";

/** Roles and the audit log, each shown to those allowed to read it. */
export function AccessPanel() {
  const { organization } = useActiveOrganization();
  const { can, isLoading } = usePermissions();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const organizationId = organization?.id ?? null;
  const canReadRoles = can("roles:read");
  const canReadAudit = can("audit:read");
  const roles = useRoles(organizationId, canReadRoles);
  const [target, setTarget] = useState<RoleTarget | null>(null);

  if (!organizationId || isLoading) {
    return <SkeletonRows columns="minmax(0,1fr) 150px" count={4} />;
  }
  if (!(canReadRoles || canReadAudit)) {
    return (
      <EmptyState
        description="Access needs the roles:read or audit:read permission. Ask an Owner for access."
        icon={<Lock />}
        title="You don't have permission to see access settings"
      />
    );
  }

  const asked = searchParams.get("view") === "audit" ? "audit" : "roles";
  const view: AccessView =
    (asked === "audit" && canReadAudit) || !canReadRoles ? "audit" : "roles";
  const show = (next: AccessView) => {
    const params = new URLSearchParams(searchParams);
    if (next === "audit") {
      params.set("view", "audit");
    } else {
      params.delete("view");
    }
    const search = params.toString();
    router.replace(search ? `${pathname}?${search}` : pathname, {
      scroll: false,
    });
  };
  const canManageRoles = can("roles:manage");
  const sorted = sortRoles(roles.data ?? []);
  const views = [
    ...(canReadRoles
      ? [
          {
            count: roles.data?.length,
            label: "Roles",
            value: "roles" as const,
          },
        ]
      : []),
    ...(canReadAudit ? [{ label: "Audit log", value: "audit" as const }] : []),
  ];

  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        <SegmentedControl
          aria-label="Access view"
          onValueChange={show}
          options={views}
          value={view}
        />
        <span className="flex-1" />
        {view === "roles" && canManageRoles ? (
          <Button onClick={() => setTarget({ kind: "new" })}>
            <Plus aria-hidden="true" />
            Create role
          </Button>
        ) : null}
      </div>
      {view === "roles" ? (
        <RolesView
          canManage={canManageRoles}
          isPending={roles.isPending}
          onEdit={(role) => setTarget({ kind: "edit", role })}
          roles={sorted}
        />
      ) : (
        <AuditView organizationId={organizationId} />
      )}
      {canManageRoles ? (
        <RoleDrawer
          onClose={() => setTarget(null)}
          onSaved={() =>
            Promise.all([
              queryClient.invalidateQueries({
                queryKey: peopleKeys.roles(organizationId),
              }),
              queryClient.invalidateQueries({
                queryKey: ["audit-log", organizationId],
              }),
            ])
          }
          organizationId={organizationId}
          roles={sorted}
          target={target}
        />
      ) : null}
    </>
  );
}
