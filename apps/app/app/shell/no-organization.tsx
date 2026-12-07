"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import { signOut } from "@repo/auth/client";
import { authFeatureConfig } from "@repo/config";
import { Button, toast } from "@repo/design-system";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { QuietStop } from "../(auth)/auth-errors";
import {
  AuthField,
  AuthForm,
  AuthInput,
  AuthSubmit,
  useAuthAction,
  useFieldIds,
} from "../(auth)/auth-fields";
import { AuthAlert, AuthHeading, AuthSplit } from "../(auth)/auth-split";
import { DonePanel } from "../(auth)/done-panel";
import { rememberOrganization } from "../lib/active-organization";
import { useCreateOrganization } from "./use-create-organization";

type OpenInvitation = Awaited<
  ReturnType<typeof apiClient.invitations.mine>
>["data"][number];

const JoinRow = ({
  invitation,
  onJoined,
}: {
  invitation: OpenInvitation;
  onJoined: (name: string) => void;
}) => {
  const [pending, setPending] = useState(false);
  const join = async () => {
    setPending(true);
    try {
      const { data } = await apiClient.invitations.join({
        invitationId: invitation.id,
      });
      rememberOrganization(data.organization.id);
      onJoined(data.organization.name);
      window.location.assign("/dashboard");
    } catch (cause) {
      setPending(false);
      toast.error(`Couldn't join ${invitation.organization.name}`, {
        description: getApiErrorMessage(cause, "Try again."),
      });
    }
  };
  return (
    <div className="border-wz-line-2 bg-wz-subtle flex items-center gap-3 rounded-[12px] border px-3.5 py-3">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">
          {invitation.organization.name}
        </span>
        <span className="text-wz-fg-4 truncate text-[12.5px]">
          {invitation.role?.name ?? "Member"}
          {invitation.invitedBy
            ? ` · invited by ${invitation.invitedBy.name}`
            : ""}
        </span>
      </span>
      <Button
        aria-label={`Join ${invitation.organization.name}`}
        className="h-8 rounded-[8px] px-3 text-[13px] font-medium"
        disabled={pending}
        onClick={join}
        variant="secondary"
      >
        {pending ? "Joining…" : "Join"}
      </Button>
    </div>
  );
};

/** Open invitations for the person's email, to join instead of creating. */
const Invitations = ({ onJoined }: { onJoined: (name: string) => void }) => {
  const invitations = useQuery({
    enabled: authFeatureConfig.organizationInvitations,
    queryFn: async () => (await apiClient.invitations.mine()).data,
    queryKey: ["my-invitations"],
  });
  if (!invitations.data?.length) {
    return null;
  }
  return (
    <>
      <div className="text-wz-dim flex items-center gap-3 text-[12px]">
        <span className="bg-wz-line-2 h-px flex-1" />
        or join one you were invited to
        <span className="bg-wz-line-2 h-px flex-1" />
      </div>
      {invitations.data.map((invitation) => (
        <JoinRow
          invitation={invitation}
          key={invitation.id}
          onJoined={onJoined}
        />
      ))}
    </>
  );
};

const SignedInAs = ({ email }: { email: string }) => {
  const [pending, setPending] = useState(false);
  return (
    <p className="text-wz-fg-4 m-0 text-center text-[13px]">
      Signed in as {email} ·{" "}
      <button
        className="text-wz-accent-2 hover:text-wz-accent-3 disabled:opacity-60"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          await signOut().catch(() => undefined);
          // A full navigation drops every cached query of the signed-out user.
          window.location.assign("/sign-in");
        }}
        type="button"
      >
        Sign out
      </button>
    </p>
  );
};

/**
 * Shown instead of the app while the person has no organization: create one,
 * or join one they were invited to.
 */
export const NoOrganization = ({ email }: { email: string }) => {
  const id = useFieldIds();
  const [name, setName] = useState("");
  const [ready, setReady] = useState<string | null>(null);
  const { clearError, create, error } = useCreateOrganization();
  const { action } = useAuthAction(async () => {
    if (!(await create(name))) {
      throw new QuietStop();
    }
    setReady(`${name.trim()} is ready`);
  });
  const blank = error === "Enter a name.";

  return (
    <AuthSplit>
      {ready ? (
        <DonePanel href="/dashboard" title={ready} />
      ) : (
        <>
          <AuthHeading title="Set up your organization">
            An organization holds your stores, flows, functions and database
            connections. You can invite people next.
          </AuthHeading>
          <AuthForm action={action}>
            {error && !blank ? <AuthAlert>{error}</AuthAlert> : null}
            <AuthField
              hint={
                blank
                  ? "Enter a name for your organization."
                  : "Usually your company or brand. You can change it later."
              }
              id={id("name")}
              label="Organization name"
            >
              <AuthInput
                aria-describedby={`${id("name")}-hint`}
                autoComplete="organization"
                id={id("name")}
                invalid={blank}
                maxLength={80}
                onChange={(event) => {
                  setName(event.target.value);
                  clearError();
                }}
                placeholder="Your company"
                value={name}
              />
            </AuthField>
            <AuthSubmit
              action={action}
              doneLabel="Created"
              pendingLabel="Creating…"
            >
              Create organization
            </AuthSubmit>
          </AuthForm>
          <Invitations
            onJoined={(joined) => setReady(`You joined ${joined}`)}
          />
          <SignedInAs email={email} />
        </>
      )}
    </AuthSplit>
  );
};
