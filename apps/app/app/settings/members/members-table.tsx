"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Button,
  Check,
  Ellipsis,
  ErrorAlert,
  KeyRound,
  SearchInput,
  SkeletonRows,
  Trash2,
  toast,
} from "@repo/design-system";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@repo/design-system/components/ui/dropdown-menu";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { notifyLoad } from "../../lib/action-toast";
import { formatRelative } from "../../lib/format";
import { OptionSelect } from "../../lib/option-select";
import { type Member, peopleKeys, type Role, useMembers } from "../people";
import {
  formatDay,
  Pill,
  SettingsCard,
  TableHead,
  TableRow,
} from "../settings-ui";

const COLUMNS = "minmax(0,1.6fr) 150px 120px 120px 40px";
/** Phones keep the member, their role and the menu. */
const PHONE_COLUMNS = "minmax(0,1fr) 120px 40px";
const SAVED_MS = 1500;

const isOwner = (member: Member) => member.role?.name === "Owner";

const RoleCell = ({
  canEdit,
  member,
  onChanged,
  organizationId,
  roles,
}: {
  canEdit: boolean;
  member: Member;
  onChanged: () => void;
  organizationId: string;
  roles: readonly Role[];
}) => {
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => {
    if (!saved) {
      return;
    }
    const timer = window.setTimeout(() => setSaved(false), SAVED_MS);
    return () => window.clearTimeout(timer);
  }, [saved]);
  if (isOwner(member)) {
    return (
      <Pill className="text-wz-fg bg-wz-line-2 justify-self-start">
        <KeyRound aria-hidden="true" />
        Owner
      </Pill>
    );
  }
  if (!canEdit) {
    return (
      <span className="text-[13px]">{member.role?.name ?? "No role"}</span>
    );
  }
  const change = async (roleId: string) => {
    setPending(roleId);
    try {
      await apiClient.organizations.members.updateRole({
        membershipId: member.id,
        organizationId,
        roleId,
      });
      setSaved(true);
      onChanged();
    } catch (cause) {
      toast.error(`Couldn't change ${member.user.name}'s role`, {
        description: getApiErrorMessage(cause, "Try again."),
      });
    } finally {
      setPending(null);
    }
  };
  return (
    <span className="flex min-w-0 items-center gap-2">
      <OptionSelect
        aria-label={`Role for ${member.user.name}`}
        className="h-8 min-w-0 flex-1"
        disabled={pending !== null}
        onValueChange={change}
        options={roles.map((role) => ({ label: role.name, value: role.id }))}
        value={pending ?? member.role?.id ?? ""}
      />
      {saved ? (
        <Check
          aria-label="Saved"
          className="wz-swap text-wz-green-2 size-[14px] shrink-0 stroke-[2.25]"
        />
      ) : null}
    </span>
  );
};

const RemoveConfirm = ({
  member,
  onCancel,
  onRemove,
}: {
  member: Member;
  onCancel: () => void;
  onRemove: () => void;
}) => (
  <div className="wz-up border-wz-line-1 flex items-center gap-2.5 border-t bg-[color-mix(in_srgb,var(--wz-red)_6%,transparent)] px-4 py-2.5">
    <span className="text-wz-red-5 flex-1 text-[13px]">
      Remove {member.user.name}? They lose access to every store and connection
      right away.
    </span>
    <Button onClick={onCancel} size="sm" variant="ghost">
      Cancel
    </Button>
    <Button onClick={onRemove} size="sm" variant="danger">
      Remove
    </Button>
  </div>
);

const MemberRow = ({
  canManage,
  member,
  onChanged,
  organizationId,
  organizationName,
  roles,
  you,
}: {
  canManage: boolean;
  member: Member;
  onChanged: () => void;
  organizationId: string;
  organizationName: string;
  roles: readonly Role[];
  you: boolean;
}) => {
  const [asking, setAsking] = useState(false);
  // Owners change hands in the role select; nobody removes themselves here.
  const editable = canManage && !you;
  const removable = editable && !isOwner(member);
  const remove = async () => {
    setAsking(false);
    const target = { membershipId: member.id, organizationId };
    try {
      await apiClient.organizations.members.remove(target);
      onChanged();
      toast(`Removed ${member.user.name}`, {
        action: {
          label: "Undo",
          onClick: () => {
            apiClient.organizations.members
              .restore(target)
              .then(onChanged)
              .catch((cause: unknown) => {
                toast.error(`Couldn't restore ${member.user.name}`, {
                  description: getApiErrorMessage(cause, "Invite them again."),
                });
              });
          },
        },
        description: `They can no longer open ${organizationName}.`,
      });
    } catch (cause) {
      toast.error(`Couldn't remove ${member.user.name}`, {
        description: getApiErrorMessage(cause, "Try again."),
      });
    }
  };
  return (
    <>
      <TableRow
        className="min-h-[54px]"
        columns={COLUMNS}
        phone={PHONE_COLUMNS}
      >
        <span className="flex min-w-0 flex-col">
          <span className="flex min-w-0 items-center gap-2 font-medium">
            <span className="truncate">{member.user.name}</span>
            {you ? <Pill>You</Pill> : null}
          </span>
          <span className="text-wz-fg-4 truncate text-[12.5px]">
            {member.user.email}
          </span>
        </span>
        <RoleCell
          canEdit={editable && roles.length > 0}
          member={member}
          onChanged={onChanged}
          organizationId={organizationId}
          roles={roles}
        />
        <span className="text-wz-fg-4 text-[13px] max-sm:hidden">
          {formatDay(member.createdAt)}
        </span>
        <span className="text-wz-fg-4 text-[13px] max-sm:hidden">
          {member.lastActiveAt ? formatRelative(member.lastActiveAt) : "Never"}
        </span>
        <span className="flex justify-end">
          {removable ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    aria-label={`More actions for ${member.user.name}`}
                    size="icon-sm"
                    variant="ghost"
                  />
                }
              >
                <Ellipsis aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="bg-wz-raised border-wz-border w-[210px] rounded-[12px] border p-1 shadow-[0_16px_40px_color-mix(in_srgb,var(--wz-shadow)_50%,transparent)]"
              >
                <DropdownMenuItem
                  className="text-wz-red-3 focus:text-wz-red-3 h-8 gap-2 rounded-[8px] px-2.5 text-[13px]"
                  onClick={() => setAsking(true)}
                >
                  <Trash2 aria-hidden="true" />
                  Remove from {organizationName}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </span>
      </TableRow>
      {asking ? (
        <RemoveConfirm
          member={member}
          onCancel={() => setAsking(false)}
          onRemove={remove}
        />
      ) : null}
    </>
  );
};

/** The organization's members, with role changes and removal. */
export function MembersTable({
  canManage,
  currentUserId,
  organizationId,
  organizationName,
  roles,
}: {
  canManage: boolean;
  currentUserId: string;
  organizationId: string;
  organizationName: string;
  /** Roles a member can be given; empty when the viewer can't read roles. */
  roles: readonly Role[];
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const members = useMembers(organizationId, search);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: peopleKeys.members(organizationId),
      }),
      queryClient.invalidateQueries({
        queryKey: peopleKeys.roles(organizationId),
      }),
    ]);
  const shown = members.data ?? [];
  return (
    <SettingsCard labelledBy="members-title">
      <div className="flex flex-wrap items-center gap-2.5 px-4 py-3.5">
        <h2 className="m-0 text-[15px] font-semibold" id="members-title">
          Members
        </h2>
        {members.data ? (
          <span className="text-wz-fg-4 text-[13px] tabular-nums">
            {members.data.length}
            {members.hasNextPage ? "+" : ""}
          </span>
        ) : null}
        <span className="flex-1" />
        <SearchInput
          aria-label="Find a member"
          className="h-[30px] w-[220px]"
          maxLength={320}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find a member"
          value={query}
        />
      </div>
      {members.isError ? (
        <div className="px-4 pb-4">
          <ErrorAlert
            message="Members keep their access."
            onRetry={() =>
              notifyLoad(members.refetch({ throwOnError: true }), "members")
            }
            title="Couldn't load members."
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-[640px] max-sm:min-w-0">
            <TableHead
              columns={COLUMNS}
              labels={["Member", "Role", "Joined", "Last active", ""]}
              phone={PHONE_COLUMNS}
              phoneHidden={[2, 3]}
            />
            {members.isPending ? (
              <SkeletonRows columns={COLUMNS} count={3} />
            ) : null}
            {shown.map((member) => (
              <MemberRow
                canManage={canManage}
                key={member.id}
                member={member}
                onChanged={refresh}
                organizationId={organizationId}
                organizationName={organizationName}
                roles={roles}
                you={member.user.id === currentUserId}
              />
            ))}
            {members.hasNextPage ? (
              <Button
                disabled={members.isFetchingNextPage}
                onClick={() => void members.fetchNextPage()}
                type="button"
                variant="outline"
              >
                {members.isFetchingNextPage ? "Loading…" : "Load more members"}
              </Button>
            ) : null}
            {members.isSuccess && shown.length === 0 ? (
              <div className="border-wz-line-1 text-wz-fg-4 border-t p-4">
                No members match “{query.trim()}”.
              </div>
            ) : null}
          </div>
        </div>
      )}
    </SettingsCard>
  );
}
