"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import { authClient } from "@repo/auth/client";
import {
  ActionButton,
  Button,
  Check,
  Clock,
  cn,
  Input,
  toast,
  useAction,
} from "@repo/design-system";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ReactNode, useId, useState } from "react";
import {
  type Organization,
  useActiveOrganization,
} from "../lib/active-organization";
import { plural } from "../lib/format";
import { usePermissions } from "../lib/permissions";
import {
  CardHeading,
  FieldError,
  formatDay,
  Pill,
  ReadOnlyField,
  SettingsCard,
} from "./settings-ui";

const CARD = "flex flex-col gap-3.5 p-[18px]";

const TextField = ({
  disabled,
  invalid,
  label,
  onChange,
  placeholder,
  value,
}: {
  disabled?: boolean;
  invalid: boolean;
  label: string;
  onChange: (value: string) => void;
  placeholder: string;
  value: string;
}) => {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label className="text-[13px] font-medium" htmlFor={id}>
        {label}
      </label>
      <Input
        aria-invalid={invalid || undefined}
        className="h-9"
        disabled={disabled}
        id={id}
        maxLength={80}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        value={value}
      />
    </div>
  );
};

const FooterRow = ({
  action,
  note,
}: {
  action: ReactNode;
  note: ReactNode;
}) => (
  <div className="flex flex-wrap items-center gap-2.5">
    <span className="text-wz-fg-4 text-[12.5px]">{note}</span>
    <span className="flex-1" />
    {action}
  </div>
);

/** How the viewer signs in, from their linked accounts. */
const useSignInMethod = () =>
  useQuery({
    queryFn: async () => {
      const { data, error } = await authClient.listAccounts();
      if (error) {
        throw new Error(error.message);
      }
      return data.map((account) => account.providerId);
    },
    queryKey: ["account", "sign-in-methods"],
  });

const providerName = (providerId: string) =>
  providerId.charAt(0).toUpperCase() + providerId.slice(1);

const SignInNote = ({ email }: { email: string }) => {
  const methods = useSignInMethod();
  const reset = useAction({
    failure: (cause) => ({
      description: cause instanceof Error ? cause.message : undefined,
      title: "Couldn't send the reset link",
    }),
    run: async () => {
      const { error } = await authClient.requestPasswordReset({
        email,
        redirectTo: "/reset-password",
      });
      if (error) {
        throw new Error(error.message);
      }
    },
  });
  if (!methods.data) {
    return null;
  }
  const others = methods.data.filter((method) => method !== "credential");
  if (!methods.data.includes("credential")) {
    return (
      <>Signed in with {others.map(providerName).join(" or ") || "a link"}</>
    );
  }
  let resetLabel = "Reset password";
  if (reset.phase === "pending") {
    resetLabel = "Sending link…";
  } else if (reset.phase === "done") {
    resetLabel = "Link sent";
  }
  return (
    <>
      Signed in with email and password ·{" "}
      <Button
        className="h-auto text-[12.5px]"
        disabled={reset.busy}
        onClick={() => reset.trigger()}
        variant="link"
      >
        {resetLabel}
      </Button>
    </>
  );
};

const ProfileCard = ({
  user,
}: {
  user: { email: string; emailVerified: boolean; name: string };
}) => {
  const router = useRouter();
  const [saved, setSaved] = useState(user.name);
  const [name, setName] = useState(user.name);
  const trimmed = name.trim();
  const save = useAction({
    failure: (cause) => ({
      description: cause instanceof Error ? cause.message : undefined,
      title: "Couldn't save your profile",
    }),
    onDone: () => {
      setSaved(trimmed);
      // The shell reads the name on the server.
      router.refresh();
    },
    run: async () => {
      const { error } = await authClient.updateUser({ name: trimmed });
      if (error) {
        throw new Error(error.message);
      }
    },
  });
  return (
    <SettingsCard className={CARD} labelledBy="profile-title">
      <CardHeading
        description="How you appear in run history, audit logs and invitations."
        id="profile-title"
        title="Your profile"
      />
      <div className="grid gap-3.5 md:grid-cols-2">
        <TextField
          invalid={!trimmed}
          label="Name"
          onChange={setName}
          placeholder="Your name"
          value={name}
        />
        <ReadOnlyField label="Email">
          <span className="min-w-0 flex-1 truncate">{user.email}</span>
          {user.emailVerified ? (
            <Pill className="text-wz-green-2 bg-[color-mix(in_srgb,var(--wz-green)_10%,transparent)]">
              <Check aria-hidden="true" className="stroke-[2.5]" />
              Verified
            </Pill>
          ) : null}
        </ReadOnlyField>
      </div>
      {trimmed ? null : <FieldError>Enter your name.</FieldError>}
      <FooterRow
        action={
          <ActionButton
            action={save}
            className="min-w-[120px]"
            disabled={!trimmed || trimmed === saved}
            doneLabel="Saved"
            pendingLabel="Saving…"
            variant="secondary"
          >
            Save profile
          </ActionButton>
        }
        note={<SignInNote email={user.email} />}
      />
    </SettingsCard>
  );
};

const OrganizationCard = ({
  canEdit,
  organization,
}: {
  canEdit: boolean;
  organization: Organization;
}) => {
  const { refresh } = useActiveOrganization();
  const [name, setName] = useState(organization.name);
  const trimmed = name.trim();
  const save = useAction({
    failure: (cause) => ({
      description: getApiErrorMessage(cause, "Try again."),
      title: "Couldn't rename the organization",
    }),
    onDone: () => refresh(),
    run: () =>
      apiClient.organizations.update({
        name: trimmed,
        organizationId: organization.id,
      }),
  });
  const tooShort = trimmed.length < 2;
  return (
    <SettingsCard className={CARD} labelledBy="organization-title">
      <CardHeading
        description="The workspace your stores, automation and data connections belong to."
        id="organization-title"
        title="Organization"
      />
      <div className="grid gap-3.5 md:grid-cols-2">
        <TextField
          disabled={!canEdit}
          invalid={tooShort}
          label="Organization name"
          onChange={setName}
          placeholder="Organization name"
          value={name}
        />
        <ReadOnlyField
          className="font-mono text-[12.5px]"
          label="Organization ID"
        >
          <span className="text-wz-fg-3 min-w-0 truncate">
            {organization.id}
          </span>
        </ReadOnlyField>
      </div>
      {tooShort ? <FieldError>Enter an organization name.</FieldError> : null}
      <FooterRow
        action={
          canEdit ? (
            <ActionButton
              action={save}
              className="min-w-[90px]"
              disabled={tooShort || trimmed === organization.name}
              doneLabel="Saved"
              pendingLabel="Saving…"
              variant="secondary"
            >
              Save
            </ActionButton>
          ) : null
        }
        note={`Created ${formatDay(organization.createdAt)} · ${plural(
          organization.memberCount,
          "member"
        )} · ${plural(organization.storeCount, "store")}`}
      />
    </SettingsCard>
  );
};

const RED_BOX =
  "flex rounded-[10px] border border-[color-mix(in_srgb,var(--wz-red)_25%,transparent)] text-[13px]";

const ConfirmDelete = ({
  onCancel,
  onDone,
  organization,
}: {
  onCancel: () => void;
  onDone: () => void;
  organization: Organization;
}) => {
  const id = useId();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    try {
      await apiClient.organizations.deletion.schedule({
        confirmSlug: typed.trim(),
        organizationId: organization.id,
      });
      onDone();
    } catch (cause) {
      toast.error("Couldn't schedule the deletion", {
        description: getApiErrorMessage(cause, "Try again."),
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className={cn(
        RED_BOX,
        "wz-up flex-col gap-2.5 bg-[color-mix(in_srgb,var(--wz-red)_6%,transparent)] p-3.5"
      )}
    >
      <span className="text-wz-red-5">
        This removes every store connection, flow, function, saved query and
        database connection in {organization.name}. Members lose access in 7
        days.
      </span>
      <div className="flex flex-col gap-1.5">
        <label className="text-[13px] font-medium" htmlFor={id}>
          Type{" "}
          <span className="font-mono text-[12.5px]">{organization.slug}</span>{" "}
          to confirm
        </label>
        <Input
          autoComplete="off"
          className="h-9 font-mono text-[12.5px]"
          id={id}
          onChange={(event) => setTyped(event.target.value)}
          placeholder={organization.slug}
          value={typed}
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel} variant="ghost">
          Cancel
        </Button>
        <Button
          aria-busy={busy || undefined}
          disabled={busy || typed.trim() !== organization.slug}
          onClick={confirm}
          variant="danger"
        >
          Delete organization
        </Button>
      </div>
    </div>
  );
};

const ScheduledNotice = ({
  organization,
  when,
}: {
  organization: Organization;
  when: Date | string;
}) => {
  const { refresh } = useActiveOrganization();
  const cancel = useAction({
    failure: (cause) => ({
      description: getApiErrorMessage(cause, "Try again."),
      title: "Couldn't cancel the deletion",
    }),
    holdMs: 0,
    onDone: () => refresh(),
    run: () =>
      apiClient.organizations.deletion.cancel({
        organizationId: organization.id,
      }),
  });
  return (
    <div
      className={cn(
        RED_BOX,
        "wz-up text-wz-red-5 items-center gap-2.5 bg-[color-mix(in_srgb,var(--wz-red)_8%,transparent)] px-3.5 py-3"
      )}
      role="alert"
    >
      <Clock
        aria-hidden="true"
        className="text-wz-red-2 size-[15px] shrink-0"
      />
      <span className="flex-1">
        {organization.name} will be deleted on {formatDay(when)}. Members can
        still sign in and export data until then.
      </span>
      <ActionButton
        action={cancel}
        doneLabel="Cancelled"
        pendingLabel="Cancelling…"
        variant="secondary"
      >
        Cancel deletion
      </ActionButton>
    </div>
  );
};

const DeleteOrganizationCard = ({
  isOwner,
  organization,
}: {
  isOwner: boolean;
  organization: Organization;
}) => {
  const { refresh } = useActiveOrganization();
  const [asking, setAsking] = useState(false);
  const scheduled = organization.deletionScheduledFor;
  return (
    <SettingsCard className={CARD} danger labelledBy="delete-title">
      <div className="flex items-start gap-3">
        <CardHeading
          description={`${
            isOwner ? "Only you, as an owner," : "Only an owner"
          } can delete ${organization.name}. Deletion is scheduled for 7 days later and can be cancelled until then.`}
          id="delete-title"
          title="Delete organization"
        />
        <span className="flex-1" />
        {isOwner && !asking && !scheduled ? (
          <Button onClick={() => setAsking(true)} variant="destructive">
            Delete organization…
          </Button>
        ) : null}
      </div>
      {asking && !scheduled ? (
        <ConfirmDelete
          onCancel={() => setAsking(false)}
          onDone={() => {
            setAsking(false);
            refresh();
          }}
          organization={organization}
        />
      ) : null}
      {scheduled && isOwner ? (
        <ScheduledNotice organization={organization} when={scheduled} />
      ) : null}
    </SettingsCard>
  );
};

/** Notice for members who can't cancel a scheduled deletion. */
const ScheduledBanner = ({ organization }: { organization: Organization }) =>
  organization.deletionScheduledFor ? (
    <div
      className={cn(
        RED_BOX,
        "text-wz-red-5 items-center gap-2.5 bg-[color-mix(in_srgb,var(--wz-red)_8%,transparent)] px-3.5 py-3"
      )}
      role="status"
    >
      <Clock
        aria-hidden="true"
        className="text-wz-red-2 size-[15px] shrink-0"
      />
      {organization.name} will be deleted on{" "}
      {formatDay(organization.deletionScheduledFor)}. Export what you need
      before then.
    </div>
  ) : null;

export function GeneralSettings({
  user,
}: {
  user: { email: string; emailVerified: boolean; name: string };
}) {
  const { organization } = useActiveOrganization();
  const { can, isLoading } = usePermissions();
  const isOwner = organization?.role === "Owner";
  return (
    <>
      <ProfileCard user={user} />
      {organization && !isLoading ? (
        <>
          {isOwner ? null : <ScheduledBanner organization={organization} />}
          <OrganizationCard
            canEdit={can("organization:update")}
            // Starts the field again from the saved name after a switch.
            key={organization.id}
            organization={organization}
          />
          <DeleteOrganizationCard
            isOwner={isOwner}
            organization={organization}
          />
        </>
      ) : null}
    </>
  );
}
