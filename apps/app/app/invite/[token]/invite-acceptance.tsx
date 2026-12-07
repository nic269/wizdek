"use client";

import {
  apiClient,
  getApiErrorCode,
  getApiErrorMessage,
} from "@repo/api/client";
import { signOut } from "@repo/auth/client";
import {
  Button,
  buttonVariants,
  Check,
  Clock,
  ErrorAlert,
  LoaderCircle,
  X,
} from "@repo/design-system";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { AuthSubmit, useAuthAction } from "../../(auth)/auth-fields";
import {
  AuthAlert,
  AuthHeading,
  AuthIcon,
  AuthWarning,
} from "../../(auth)/auth-split";
import { DonePanel } from "../../(auth)/done-panel";
import { notifyLoad } from "../../lib/action-toast";
import { rememberOrganization } from "../../lib/active-organization";
import { formatDate, formatShortDate } from "../../lib/format";

type Preview = Awaited<
  ReturnType<typeof apiClient.invitations.preview>
>["data"];

const FULL = "h-10 w-full rounded-[9px] text-sm font-medium";
const LINK = "text-wz-accent-2 hover:text-wz-accent-3";

/** The button an ended invitation offers: back to the app, or to sign-in. */
const Exit = ({
  href,
  label,
  primary,
}: {
  href: string;
  label: string;
  primary?: boolean;
}) => (
  <Link
    className={buttonVariants({
      className: FULL,
      variant: primary ? "default" : "secondary",
    })}
    href={href}
  >
    {label}
  </Link>
);

const Ended = ({
  children,
  exit,
  icon,
  title,
  tone,
}: {
  children: ReactNode;
  exit: ReactNode;
  icon: ReactNode;
  title: string;
  tone: "amber" | "green" | "red" | "neutral";
}) => (
  <>
    <AuthIcon tone={tone}>{icon}</AuthIcon>
    <AuthHeading title={title}>{children}</AuthHeading>
    {exit}
  </>
);

/** An invitation that can no longer be accepted, and why. */
const EndedInvitation = ({
  preview,
  signedIn,
}: {
  preview: Preview;
  signedIn: boolean;
}) => {
  const organization = preview.organization.name;
  const inviter = preview.invitedBy?.name ?? `an admin of ${organization}`;
  const back = signedIn ? (
    <Exit href="/dashboard" label="Open Wizdek" />
  ) : (
    <Exit href="/sign-in" label="Back to sign in" />
  );
  if (preview.status === "ACCEPTED") {
    return (
      <Ended
        exit={<Exit href="/dashboard" label={`Open ${organization}`} primary />}
        icon={<Check />}
        title={`You’ve already joined ${organization}`}
        tone="green"
      >
        {preview.acceptedAt
          ? `This invitation was used on ${formatShortDate(preview.acceptedAt)}. `
          : "This invitation was already used. "}
        Open the workspace to continue.
      </Ended>
    );
  }
  if (preview.status === "REVOKED") {
    return (
      <Ended
        exit={back}
        icon={<X />}
        title="This invitation was revoked"
        tone="red"
      >
        An admin of {organization} cancelled it. Ask them if you still need
        access.
      </Ended>
    );
  }
  if (preview.status === "DECLINED") {
    return (
      <Ended
        exit={back}
        icon={<X />}
        title="You declined this invitation"
        tone="neutral"
      >
        Ask {inviter} for a new one if you change your mind.
      </Ended>
    );
  }
  return (
    <Ended
      exit={back}
      icon={<Clock />}
      title="This invitation has expired"
      tone="amber"
    >
      Invitations work for 7 days. Ask {inviter} to send a new one.
    </Ended>
  );
};

/** Signs out, then opens sign-in to come back to this invitation. */
const SwitchAccount = ({
  callbackUrl,
  email,
}: {
  callbackUrl: string;
  email: string;
}) => {
  const [pending, setPending] = useState(false);
  return (
    <button
      className={`${LINK} disabled:opacity-60`}
      disabled={pending}
      onClick={async () => {
        setPending(true);
        await signOut().catch(() => undefined);
        window.location.assign(
          `/sign-in?callbackUrl=${encodeURIComponent(callbackUrl)}`
        );
      }}
      type="button"
    >
      Sign in as {email}
    </button>
  );
};

const Details = ({ preview }: { preview: Preview }) => (
  <dl className="bg-wz-subtle border-wz-line-2 m-0 rounded-[12px] border px-3.5 py-1">
    {[
      ["Organization", preview.organization.name],
      ["Your role", preview.role?.name ?? "Member"],
      ["Invited email", preview.email],
      ["Expires", formatDate(preview.expiresAt)],
    ].map(([label, value]) => (
      <div
        className="border-wz-line-2 flex justify-between gap-3 border-t py-2.5 text-[13px] first:border-t-0"
        key={label}
      >
        <dt className="text-wz-fg-4">{label}</dt>
        <dd className="m-0 truncate font-medium">{value}</dd>
      </div>
    ))}
  </dl>
);

const PendingInvitation = ({
  preview,
  token,
  viewerEmail,
}: {
  preview: Preview;
  token: string;
  viewerEmail: string | null;
}) => {
  const router = useRouter();
  const callbackUrl = `/invite/${token}`;
  const organization = preview.organization.name;
  const [joined, setJoined] = useState(false);
  const [declined, setDeclined] = useState(false);
  const mismatch =
    viewerEmail !== null &&
    viewerEmail.toLowerCase() !== preview.email.toLowerCase();

  const accept = useAuthAction(async () => {
    try {
      const { data } = await apiClient.invitations.accept({ token });
      rememberOrganization(data.organization.id);
      setJoined(true);
      window.location.assign("/dashboard");
    } catch (cause) {
      if (getApiErrorCode(cause) === "UNAUTHORIZED") {
        router.push(`/sign-in?callbackUrl=${encodeURIComponent(callbackUrl)}`);
        return;
      }
      throw new Error(
        getApiErrorMessage(cause, "Couldn't accept the invitation.")
      );
    }
  });
  const decline = useAuthAction(async () => {
    try {
      await apiClient.invitations.decline({ token });
      setDeclined(true);
    } catch (cause) {
      throw new Error(
        getApiErrorMessage(cause, "Couldn't decline the invitation.")
      );
    }
  });
  const error = accept.error ?? decline.error;

  if (joined) {
    return <DonePanel href="/dashboard" title={`You joined ${organization}`} />;
  }
  if (declined) {
    return (
      <AuthHeading title="Invitation declined">
        {preview.invitedBy ? `We let ${preview.invitedBy.name} know. ` : ""}
        You can close this page.
      </AuthHeading>
    );
  }
  const query = `?callbackUrl=${encodeURIComponent(callbackUrl)}`;
  return (
    <>
      <AuthHeading title={`Join ${organization} on Wizdek`}>
        {preview.invitedBy ? (
          <>
            <strong>{preview.invitedBy.name}</strong> invited you
          </>
        ) : (
          "You were invited"
        )}{" "}
        to work on {organization}’s stores, automation and data.
      </AuthHeading>
      <Details preview={preview} />
      {error ? <AuthAlert>{error}</AuthAlert> : null}
      {mismatch ? (
        <AuthWarning>
          You’re signed in as {viewerEmail}. This invitation is for{" "}
          {preview.email}.{" "}
          <SwitchAccount callbackUrl={callbackUrl} email={preview.email} />
        </AuthWarning>
      ) : null}
      {viewerEmail ? (
        <AuthSubmit
          action={accept.action}
          disabled={mismatch}
          doneLabel={`Joined ${organization}`}
          pendingLabel="Joining…"
        >
          Accept and join {organization}
        </AuthSubmit>
      ) : (
        <div className="flex flex-col gap-2.5">
          <p className="text-wz-fg-3 m-0">
            Sign in or create an account with{" "}
            <strong className="text-wz-fg font-medium">{preview.email}</strong>{" "}
            to accept.
          </p>
          <Link
            className={buttonVariants({ className: FULL })}
            href={`/sign-up${query}`}
          >
            Create account
          </Link>
          <Link
            className={buttonVariants({
              className: FULL,
              variant: "secondary",
            })}
            href={`/sign-in${query}`}
          >
            Sign in
          </Link>
        </div>
      )}
      <Button
        className={`${FULL} text-wz-fg-3 -mt-2`}
        disabled={decline.action.busy || accept.action.busy}
        onClick={() => decline.action.trigger()}
        variant="ghost"
      >
        {decline.action.busy ? "Declining…" : "Decline"}
      </Button>
    </>
  );
};

export function InviteAcceptance({
  token,
  viewerEmail,
}: {
  token: string;
  viewerEmail: string | null;
}) {
  const preview = useQuery({
    queryFn: async () => (await apiClient.invitations.preview({ token })).data,
    queryKey: ["invitation-preview", token],
    retry: false,
  });
  if (preview.isPending) {
    return (
      <div className="text-wz-fg-3 flex items-center gap-2.5" role="status">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        Loading the invitation…
      </div>
    );
  }
  if (preview.isError) {
    if (getApiErrorCode(preview.error) === "INVITATION_NOT_FOUND") {
      return (
        <Ended
          exit={
            <Exit
              href={viewerEmail ? "/dashboard" : "/sign-in"}
              label={viewerEmail ? "Open Wizdek" : "Back to sign in"}
            />
          }
          icon={<X />}
          title="This invitation link isn’t valid"
          tone="amber"
        >
          Check that you opened the whole link, or ask for a new invitation.
        </Ended>
      );
    }
    return (
      <ErrorAlert
        message={getApiErrorMessage(preview.error, "Try again.")}
        onRetry={() =>
          notifyLoad(preview.refetch({ throwOnError: true }), "invitation")
        }
        title="Couldn't load the invitation."
      />
    );
  }
  if (preview.data.status !== "PENDING") {
    return (
      <EndedInvitation preview={preview.data} signedIn={viewerEmail !== null} />
    );
  }
  return (
    <PendingInvitation
      preview={preview.data}
      token={token}
      viewerEmail={viewerEmail}
    />
  );
}
