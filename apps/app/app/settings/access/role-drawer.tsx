"use client";

import { CUSTOM_ROLE_DEFAULT_PERMISSION_KEYS } from "@repo/access-control";
import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  ActionButton,
  Button,
  Check,
  CircleAlert,
  cn,
  Input,
  Trash2,
  toast,
  useAction,
} from "@repo/design-system";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { useId, useState } from "react";
import { plural } from "../../lib/format";
import { OptionSelect } from "../../lib/option-select";
import type { Role } from "../people";
import { FieldError } from "../settings-ui";
import { PERMISSION_GROUPS, permissionsFromKeys } from "./access-model";

const keyOf = ({ action, module }: { action: string; module: string }) =>
  `${module}:${action}`;

/** What the drawer opens on: a new role, or a custom role to edit. */
export type RoleTarget = { kind: "new" } | { kind: "edit"; role: Role };

const PermissionGrid = ({
  keys,
  onToggle,
}: {
  keys: ReadonlySet<string>;
  onToggle: (key: string) => void;
}) => (
  <div className="flex flex-col gap-3.5">
    {PERMISSION_GROUPS.map((group) => (
      <div className="flex flex-col gap-1.5" key={group.group}>
        <span className="text-wz-fg-4 text-[12px]">{group.group}</span>
        <div className="flex flex-wrap gap-1.5">
          {group.items.map((item) => {
            const on = keys.has(item.key);
            return (
              <button
                aria-pressed={on}
                className={cn(
                  "bg-wz-panel border-wz-border text-wz-fg hover:border-wz-border-3 focus-visible:outline-wz-accent inline-flex h-7 items-center gap-1.5 rounded-[7px] border px-2.5 text-[12.5px] outline-none focus-visible:outline-2 focus-visible:outline-offset-2",
                  on &&
                    "border-[color-mix(in_srgb,var(--wz-accent)_45%,transparent)]"
                )}
                key={item.key}
                onClick={() => onToggle(item.key)}
                type="button"
              >
                {on ? (
                  <Check
                    aria-hidden="true"
                    className="text-wz-accent-2 size-3 stroke-[2.5]"
                  />
                ) : null}
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
    ))}
  </div>
);

const InUseNote = ({ blocked, count }: { blocked: boolean; count: number }) => (
  <div className="text-wz-amber-2 flex gap-2 rounded-[10px] border border-[color-mix(in_srgb,var(--wz-amber)_25%,transparent)] bg-[color-mix(in_srgb,var(--wz-amber)_8%,transparent)] px-3 py-2.5 text-[13px]">
    <CircleAlert aria-hidden="true" className="mt-0.5 size-[15px] shrink-0" />
    <span>
      {blocked
        ? `Move the ${plural(count, "member")} with this role to another role before deleting it.`
        : `${plural(count, "member")} ${count === 1 ? "has" : "have"} this role. They get the new permissions right away.`}
    </span>
  </div>
);

const RoleForm = ({
  onClose,
  onSaved,
  organizationId,
  roles,
  target,
}: {
  onClose: () => void;
  onSaved: () => void;
  organizationId: string;
  roles: readonly Role[];
  target: RoleTarget;
}) => {
  const ids = useId();
  const editing = target.kind === "edit" ? target.role : null;
  const [name, setName] = useState(editing?.name ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [from, setFrom] = useState("none");
  const [keys, setKeys] = useState<Set<string>>(
    () =>
      new Set(
        editing
          ? editing.permissions.map(keyOf)
          : CUSTOM_ROLE_DEFAULT_PERMISSION_KEYS
      )
  );
  const [tried, setTried] = useState(false);
  const [deleteBlocked, setDeleteBlocked] = useState(false);
  const trimmed = name.trim();
  const nameError = tried && trimmed.length < 2 ? "Enter a role name." : null;
  const noPermissions = tried && keys.size === 0;
  const inUse = editing?._count.memberships ?? 0;
  const system = roles.filter((role) => role.isSystem);

  const save = useAction({
    failure: (cause) => ({
      description: getApiErrorMessage(cause, "Try again."),
      title: "Couldn't save the role",
    }),
    holdMs: 600,
    onDone: () => {
      onSaved();
      onClose();
    },
    run: () => {
      const body = {
        description: description.trim(),
        name: trimmed,
        organizationId,
        permissions: permissionsFromKeys(keys),
      };
      return editing
        ? apiClient.organizations.roles.update({
            ...body,
            expectedUpdatedAt: editing.updatedAt,
            roleId: editing.id,
          })
        : apiClient.organizations.roles.create(body);
    },
  });
  const submit = {
    ...save,
    trigger: async () => {
      setTried(true);
      if (trimmed.length >= 2 && keys.size > 0) {
        await save.trigger();
      }
    },
  };
  const remove = async () => {
    if (!editing) {
      return;
    }
    if (inUse > 0) {
      setDeleteBlocked(true);
      return;
    }
    try {
      await apiClient.organizations.roles.delete({
        organizationId,
        expectedUpdatedAt: editing.updatedAt,
        roleId: editing.id,
      });
      onSaved();
      onClose();
    } catch (cause) {
      toast.error(`Couldn't delete ${editing.name}`, {
        description: getApiErrorMessage(cause, "Try again."),
      });
    }
  };
  const toggle = (key: string) =>
    setKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  const startFrom = (roleId: string) => {
    setFrom(roleId);
    const source = roles.find((role) => role.id === roleId);
    if (source) {
      setKeys(new Set(source.permissions.map(keyOf)));
    }
  };

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit.trigger();
      }}
    >
      <SheetHeader>
        <SheetTitle>
          {editing ? `Edit ${editing.name}` : "Create role"}
        </SheetTitle>
        <SheetDescription>
          Pick what this role can do. Changes apply to everyone with the role
          the next time they load a page.
        </SheetDescription>
      </SheetHeader>
      <SheetBody>
        <div className="flex flex-col gap-1.5">
          <label className="text-[13px] font-medium" htmlFor={`${ids}-name`}>
            Name
          </label>
          <Input
            aria-invalid={nameError ? true : undefined}
            className="h-9"
            id={`${ids}-name`}
            maxLength={40}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ops support"
            value={name}
          />
          {nameError ? <FieldError>{nameError}</FieldError> : null}
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-[13px] font-medium" htmlFor={`${ids}-desc`}>
            Description
          </label>
          <Input
            className="h-9"
            id={`${ids}-desc`}
            maxLength={160}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What people with this role do"
            value={description}
          />
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-[13px] font-medium">Start from</span>
          <OptionSelect
            aria-label="Copy permissions from"
            className="h-8 w-[160px]"
            onValueChange={startFrom}
            options={[
              { label: "Nothing", value: "none" },
              ...system.map((role) => ({ label: role.name, value: role.id })),
            ]}
            value={from}
          />
          <span className="flex-1" />
          <span className="text-wz-fg-4 text-[12.5px] tabular-nums">
            {plural(keys.size, "permission")}
          </span>
        </div>
        <PermissionGrid keys={keys} onToggle={toggle} />
        {noPermissions ? (
          <FieldError>Pick at least one permission.</FieldError>
        ) : null}
        {editing && inUse > 0 ? (
          <InUseNote blocked={deleteBlocked} count={inUse} />
        ) : null}
      </SheetBody>
      <SheetFooter>
        {editing ? (
          <Button
            aria-label={`Delete ${editing.name}`}
            className="text-wz-red-3 hover:text-wz-red-3 mr-auto"
            onClick={remove}
            variant="ghost"
          >
            <Trash2 aria-hidden="true" />
            Delete
          </Button>
        ) : null}
        <Button onClick={onClose} variant="ghost">
          Cancel
        </Button>
        <ActionButton
          action={submit}
          className="min-w-[110px]"
          doneLabel="Saved"
          pendingLabel="Saving…"
        >
          {editing ? "Save role" : "Create role"}
        </ActionButton>
      </SheetFooter>
    </form>
  );
};

/** The drawer to create a custom role or change one. */
export function RoleDrawer({
  onClose,
  onSaved,
  organizationId,
  roles,
  target,
}: {
  onClose: () => void;
  onSaved: () => void;
  organizationId: string;
  roles: readonly Role[];
  target: RoleTarget | null;
}) {
  const [open, setOpen] = useState(target !== null);
  const [shown, setShown] = useState(target);
  if (target && target !== shown) {
    setShown(target);
    setOpen(true);
  }
  return (
    <Sheet
      onOpenChange={(next) => setOpen(next)}
      onOpenChangeComplete={(visible) => {
        if (!visible) {
          setShown(null);
          onClose();
        }
      }}
      open={open && shown !== null}
    >
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-[min(520px,calc(100%-16px))]"
        side="right"
      >
        {shown ? (
          <RoleForm
            key={shown.kind === "edit" ? shown.role.id : "new"}
            onClose={() => setOpen(false)}
            onSaved={onSaved}
            organizationId={organizationId}
            roles={roles}
            target={shown}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
