"use client";

import {
  EmptyState,
  Lock,
  ReadOnlyBanner,
  SkeletonRows,
} from "@repo/design-system";
import { useActiveOrganization } from "../../lib/active-organization";
import { usePermissions } from "../../lib/permissions";
import { sortRoles } from "../access/access-model";
import { useRoles } from "../people";
import { InvitationsTable } from "./invitations-table";
import { InviteCard } from "./invite-card";
import { MembersTable } from "./members-table";

const isOwnerRole = (role: { isSystem: boolean; name: string }) =>
  role.isSystem && role.name === "Owner";

export function MembersPanel({ currentUserId }: { currentUserId: string }) {
  const { organization } = useActiveOrganization();
  const { can, isLoading } = usePermissions();
  const organizationId = organization?.id ?? null;
  const canReadRoles = can("roles:read");
  const roles = useRoles(organizationId, canReadRoles);
  if (!organization || isLoading) {
    return <SkeletonRows columns="minmax(0,1fr) 150px 120px" count={3} />;
  }
  if (!can("members:read")) {
    return (
      <EmptyState
        description="Seeing members needs the members:read permission. Ask an Owner for access."
        icon={<Lock />}
        title="You don't have permission to see members"
      />
    );
  }
  const canInvite = can("members:invite");
  const canManage = can("members:manage");
  const sorted = sortRoles(roles.data ?? []);
  // Only an Owner hands over ownership; invitations never grant it.
  const assignable = sorted.filter(
    (role) => organization.role === "Owner" || !isOwnerRole(role)
  );
  const invitable =
    canManage && roles.data
      ? sorted.filter((role) => !isOwnerRole(role))
      : null;
  return (
    <>
      {canInvite ? (
        <InviteCard organizationId={organization.id} roles={invitable} />
      ) : (
        <ReadOnlyBanner>
          You can see members but not invite them. Inviting needs{" "}
          <strong>members:invite</strong>.
        </ReadOnlyBanner>
      )}
      <MembersTable
        canManage={canManage}
        currentUserId={currentUserId}
        organizationId={organization.id}
        organizationName={organization.name}
        roles={assignable}
      />
      <InvitationsTable
        canInvite={canInvite}
        organizationId={organization.id}
      />
    </>
  );
}
