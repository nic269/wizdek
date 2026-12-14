"use client";

import { Button, PencilLine, SkeletonRows } from "@repo/design-system";
import type { Role } from "../people";
import { Pill, SettingsCard, TableHead, TableRow } from "../settings-ui";
import { BUILT_IN_ROLES, describePermissions } from "./access-model";

const COLUMNS = "minmax(0,1.2fr) 90px 90px minmax(0,2fr) 40px";
/** Phones keep the role, its member count and the edit button. */
const PHONE_COLUMNS = "minmax(0,1fr) 64px 40px";

const descriptionOf = (role: Role) =>
  role.description ??
  (role.isSystem ? BUILT_IN_ROLES[role.name]?.description : undefined) ??
  "";

/** The organization's roles; custom ones open in the role drawer. */
export function RolesView({
  canManage,
  isPending,
  onEdit,
  roles,
}: {
  canManage: boolean;
  isPending: boolean;
  onEdit: (role: Role) => void;
  roles: readonly Role[];
}) {
  return (
    <>
      <SettingsCard className="overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[680px] pt-3 max-sm:min-w-0">
            <TableHead
              columns={COLUMNS}
              labels={["Role", "Type", "Members", "Permissions", ""]}
              phone={PHONE_COLUMNS}
              phoneHidden={[1, 3]}
            />
            {isPending ? <SkeletonRows columns={COLUMNS} count={4} /> : null}
            {roles.map((role) => (
              <TableRow
                className="min-h-[52px]"
                columns={COLUMNS}
                key={role.id}
                phone={PHONE_COLUMNS}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{role.name}</span>
                  <span className="text-wz-fg-4 truncate text-[12.5px]">
                    {descriptionOf(role)}
                  </span>
                </span>
                <span className="max-sm:hidden">
                  {role.isSystem ? (
                    <Pill>System</Pill>
                  ) : (
                    <Pill className="text-wz-accent-2 bg-wz-accent-tint">
                      Custom
                    </Pill>
                  )}
                </span>
                <span className="text-[13px] tabular-nums">
                  {role._count.memberships}
                </span>
                <span className="text-wz-fg-3 truncate text-[12.5px] max-sm:hidden">
                  {describePermissions(role.permissions)}
                </span>
                <span className="flex justify-end">
                  {canManage && !role.isSystem ? (
                    <Button
                      aria-label={`Edit ${role.name}`}
                      onClick={() => onEdit(role)}
                      size="icon-sm"
                      variant="ghost"
                    >
                      <PencilLine aria-hidden="true" />
                    </Button>
                  ) : null}
                </span>
              </TableRow>
            ))}
          </div>
        </div>
      </SettingsCard>
      <p className="text-wz-fg-4 m-0 text-[12.5px]">
        System roles can’t be changed. Copy one into a custom role to adjust its
        permissions.
      </p>
    </>
  );
}
