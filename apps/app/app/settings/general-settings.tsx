"use client";

import { authClient } from "@repo/auth/client";
import {
  BadgeCheck,
  Button,
  Input,
  initialsOf,
  Lock,
  notifyAction,
} from "@repo/design-system";
import { Field, FieldLabel } from "@repo/design-system/components/ui/field";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";
import { useActiveOrganization } from "../lib/active-organization";
import { usePermissions } from "../lib/permissions";

/** A settings section: a 240px label column beside its fields. */
const SettingsSection = ({
  children,
  description,
  title,
}: {
  children: ReactNode;
  description: string;
  title: string;
}) => (
  <section className="grid gap-x-6 gap-y-3 border-border border-b pb-[22px] md:grid-cols-[minmax(180px,240px)_minmax(0,1fr)]">
    <div>
      <h2 className="font-semibold text-sm leading-[1.3]">{title}</h2>
      <p className="text-muted-foreground text-sm leading-normal">
        {description}
      </p>
    </div>
    <div className="flex flex-col gap-3.5">{children}</div>
  </section>
);

const FieldNote = ({
  children,
  icon,
}: {
  children: ReactNode;
  icon: ReactNode;
}) => (
  <p className="flex items-center gap-1.5 text-muted-foreground text-sm leading-[1.4] [&_svg]:size-[13px]">
    {icon}
    {children}
  </p>
);

const OrganizationSection = () => {
  const { organization } = useActiveOrganization();
  const { can } = usePermissions();
  if (!organization) {
    return null;
  }
  return (
    <SettingsSection
      description="Everything in wizdek belongs to an organization."
      title="Organization"
    >
      <Field className="max-w-[420px] gap-1.5">
        <FieldLabel htmlFor="organization-name">Organization name</FieldLabel>
        <Input
          className="bg-sunken"
          id="organization-name"
          readOnly
          value={organization.name}
        />
        <FieldNote icon={<Lock />}>
          {can("organization:update")
            ? "Renaming the organization isn't available yet."
            : "Only Owners can rename the organization."}
        </FieldNote>
      </Field>
    </SettingsSection>
  );
};

export function GeneralSettings({
  user,
}: {
  user: { email: string; emailVerified: boolean; name: string };
}) {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [isSaving, setIsSaving] = useState(false);
  const trimmed = name.trim();
  const changed = trimmed.length > 0 && trimmed !== user.name;

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!changed) {
      return;
    }
    setIsSaving(true);
    const update = async () => {
      const { error } = await authClient.updateUser({ name: trimmed });
      if (error) {
        throw new Error(error.message);
      }
      // The shell reads the name on the server.
      router.refresh();
    };
    await notifyAction(update(), {
      error: "Could not save your profile. Try again.",
      loading: "Saving profile…",
      success: "Settings saved",
    }).catch(() => undefined);
    setIsSaving(false);
  };

  return (
    <form className="flex max-w-[860px] flex-col gap-[18px]" onSubmit={save}>
      <SettingsSection
        description="Shown to teammates on runs, saved queries and the audit log."
        title="Your profile"
      >
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-11 place-items-center rounded-full bg-[#e9e3dc] font-semibold text-[#5a4636] text-sm leading-none"
          >
            {initialsOf(trimmed || user.name)}
          </span>
          <p className="text-muted-foreground text-sm leading-[1.4]">
            Initials are generated from your name.
          </p>
        </div>
        <Field className="max-w-[420px] gap-1.5">
          <FieldLabel htmlFor="profile-name">Name</FieldLabel>
          <Input
            autoComplete="name"
            id="profile-name"
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
            required
            value={name}
          />
        </Field>
        <Field className="max-w-[420px] gap-1.5">
          <FieldLabel htmlFor="profile-email">Email</FieldLabel>
          <div className="relative">
            <Input
              className="bg-sunken pr-24 text-muted-foreground"
              id="profile-email"
              readOnly
              value={user.email}
            />
            {user.emailVerified ? (
              <span className="absolute inset-y-0 right-2.5 inline-flex items-center gap-1 font-medium text-(--status-success-fg) text-xs">
                <BadgeCheck className="size-[13px]" />
                Verified
              </span>
            ) : null}
          </div>
        </Field>
      </SettingsSection>
      <OrganizationSection />
      <div className="flex gap-2">
        <Button disabled={!changed || isSaving} type="submit">
          {isSaving ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
