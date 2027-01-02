"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Button,
  Check,
  cn,
  ErrorAlert,
  Link2,
  LoaderCircle,
  Mail,
  SkeletonRows,
  toast,
} from "@repo/design-system";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { notifyLoad } from "../../lib/action-toast";
import { formatRelative, plural } from "../../lib/format";
import { Pill, SettingsCard, TableHead, TableRow } from "../settings-ui";

type InvitationsPage = Awaited<
  ReturnType<typeof apiClient.organizations.invitations.list>
>;
type Invitation = InvitationsPage["data"][number];

const COLUMNS = "minmax(0,1.6fr) 110px 130px 140px minmax(0,1.3fr)";
/** Phones keep the email and status, with the actions on a line below. */
const PHONE_COLUMNS = "minmax(0,1fr) 100px";
const DAY = 24 * 60 * 60 * 1000;
const COPIED_MS = 1600;

export const invitationsKey = (organizationId: string | null) => [
  "invitations",
  organizationId,
];

/** Every invitation still open: pending, or expired and resendable. */
const readOpenInvitations = async (organizationId: string) => {
  const open: Invitation[] = [];
  let cursor: string | null = null;
  do {
    const page: InvitationsPage =
      await apiClient.organizations.invitations.list({
        limit: 100,
        organizationId,
        ...(cursor ? { cursor } : {}),
      });
    open.push(
      ...page.data.filter(
        ({ status, role }) =>
          Boolean(role) && (status === "PENDING" || status === "EXPIRED")
      )
    );
    cursor = page.pageInfo.nextCursor;
  } while (cursor);
  return open;
};

const statusText = (invitation: Invitation, now = Date.now()) => {
  if (invitation.status === "EXPIRED") {
    return `Expired ${formatRelative(invitation.expiresAt)}`;
  }
  const days = Math.ceil(
    (new Date(invitation.expiresAt).getTime() - now) / DAY
  );
  return days <= 1 ? "Expires today" : `Expires in ${plural(days, "day")}`;
};

/**
 * Copies a text that is still being fetched. Handing the clipboard a
 * promise keeps the click's permission in browsers that drop it after an
 * await.
 */
const copyPending = async (text: Promise<string>) => {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/plain": text.then(
          (value) => new Blob([value], { type: "text/plain" })
        ),
      }),
    ]);
    return;
  }
  await navigator.clipboard.writeText(await text);
};

const useFlag = () => {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) {
      return;
    }
    const timer = window.setTimeout(() => setOn(false), COPIED_MS);
    return () => window.clearTimeout(timer);
  }, [on]);
  return [on, () => setOn(true)] as const;
};

const CopyLinkButton = ({
  invitation,
  organizationId,
}: {
  invitation: Invitation;
  organizationId: string;
}) => {
  const [copied, flash] = useFlag();
  const copy = async () => {
    const link = apiClient.organizations.invitations
      .renew({ invitationId: invitation.id, organizationId, send: false })
      .then(({ data }) => data.acceptUrl);
    try {
      await copyPending(link);
      flash();
    } catch (cause) {
      const url = await link.catch(() => null);
      if (!url) {
        toast.error("Couldn't make a new invite link", {
          description: getApiErrorMessage(cause, "Try again."),
        });
        return;
      }
      // The old link already stopped working, so the new one must reach
      // the person even when the clipboard refuses it.
      toast.error("Couldn't copy the new invite link", {
        action: {
          label: "Copy",
          onClick: () => {
            navigator.clipboard.writeText(url).catch(() => undefined);
          },
        },
        description: url,
      });
    }
  };
  return (
    <Button
      aria-label={`Copy a new invite link for ${invitation.email}`}
      className="min-w-[104px]"
      onClick={copy}
      size="sm"
      variant="ghost"
    >
      {copied ? (
        <span className="wz-swap text-wz-green-2">
          <Check aria-hidden="true" className="stroke-[2.25]" />
          Copied
        </span>
      ) : (
        <span className="wz-swap">
          <Link2 aria-hidden="true" />
          Copy link
        </span>
      )}
    </Button>
  );
};

const ResendButton = ({
  invitation,
  onSent,
  organizationId,
}: {
  invitation: Invitation;
  onSent: () => void;
  organizationId: string;
}) => {
  const [sending, setSending] = useState(false);
  const resend = async () => {
    setSending(true);
    try {
      const { data } = await apiClient.organizations.invitations.renew({
        invitationId: invitation.id,
        organizationId,
        send: true,
      });
      if (data.delivery === "failed") {
        toast.error(`The email to ${data.email} didn't send`, {
          description: "Use Copy link and send it yourself.",
        });
      }
      onSent();
    } catch (cause) {
      toast.error("Couldn't resend the invitation", {
        description: getApiErrorMessage(cause, "Try again."),
      });
    } finally {
      setSending(false);
    }
  };
  return (
    <Button
      aria-busy={sending || undefined}
      aria-label={`Resend the invitation to ${invitation.email}`}
      className="min-w-[84px]"
      disabled={sending}
      onClick={resend}
      size="sm"
      variant="ghost"
    >
      <span className="wz-swap">
        {sending ? (
          <LoaderCircle aria-hidden="true" className="animate-spin" />
        ) : (
          <Mail aria-hidden="true" />
        )}
        {sending ? "Sending" : "Resend"}
      </span>
    </Button>
  );
};

const InvitationRow = ({
  canInvite,
  invitation,
  onChanged,
  organizationId,
}: {
  canInvite: boolean;
  invitation: Invitation;
  onChanged: () => void;
  organizationId: string;
}) => {
  const [asking, setAsking] = useState(false);
  const expired = invitation.status === "EXPIRED";
  const revoke = async () => {
    setAsking(false);
    const target = { invitationId: invitation.id, organizationId };
    try {
      await apiClient.organizations.invitations.revoke(target);
      onChanged();
      toast("Invitation revoked", {
        action: {
          label: "Undo",
          onClick: () => {
            apiClient.organizations.invitations
              .restore(target)
              .then(onChanged)
              .catch((cause: unknown) => {
                toast.error("Couldn't restore the invitation", {
                  description: getApiErrorMessage(cause, "Invite them again."),
                });
              });
          },
        },
        description: `The link sent to ${invitation.email} no longer works.`,
      });
    } catch (cause) {
      toast.error("Couldn't revoke the invitation", {
        description: getApiErrorMessage(cause, "Try again."),
      });
    }
  };
  return (
    <TableRow
      className="min-h-[50px] max-sm:py-2.5"
      columns={COLUMNS}
      phone={PHONE_COLUMNS}
    >
      <span className="truncate font-medium">{invitation.email}</span>
      <span className="truncate text-[13px] max-sm:hidden">
        {invitation.role?.name ?? invitation.roleNameSnapshot ?? "Member"}
      </span>
      <span className="text-wz-fg-4 truncate text-[13px] max-sm:hidden">
        {invitation.invitedBy?.name ?? "A former member"}
      </span>
      <span>
        <Pill
          className={cn(
            expired &&
              "text-wz-amber-3 bg-[color-mix(in_srgb,var(--wz-amber)_12%,transparent)]"
          )}
        >
          {statusText(invitation)}
        </Pill>
      </span>
      <span className="flex items-center justify-end gap-1 max-sm:col-span-2 max-sm:justify-start max-sm:empty:hidden">
        {canInvite && asking ? (
          <span className="wz-swap gap-1.5">
            <span className="text-wz-red-5 text-[12.5px]">Revoke?</span>
            <Button onClick={() => setAsking(false)} size="sm" variant="ghost">
              Keep
            </Button>
            <Button onClick={revoke} size="sm" variant="danger">
              Revoke
            </Button>
          </span>
        ) : null}
        {canInvite && !asking ? (
          <>
            {expired ? (
              <ResendButton
                invitation={invitation}
                onSent={onChanged}
                organizationId={organizationId}
              />
            ) : (
              <CopyLinkButton
                invitation={invitation}
                organizationId={organizationId}
              />
            )}
            <Button
              className="text-wz-red-3 hover:text-wz-red-3"
              onClick={() => setAsking(true)}
              size="sm"
              variant="ghost"
            >
              Revoke
            </Button>
          </>
        ) : null}
      </span>
    </TableRow>
  );
};

/** Open invitations with copy, resend and revoke. */
export function InvitationsTable({
  canInvite,
  organizationId,
}: {
  canInvite: boolean;
  organizationId: string;
}) {
  const queryClient = useQueryClient();
  const invitations = useQuery({
    queryFn: () => readOpenInvitations(organizationId),
    queryKey: invitationsKey(organizationId),
  });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: invitationsKey(organizationId) });
  const list = invitations.data ?? [];
  return (
    <SettingsCard className="overflow-hidden" labelledBy="invitations-title">
      <div className="flex items-center gap-2.5 px-4 py-3.5">
        <h2 className="m-0 text-[15px] font-semibold" id="invitations-title">
          Invitations
        </h2>
        {invitations.data ? (
          <span className="text-wz-fg-4 text-[13px] tabular-nums">
            {list.length}
          </span>
        ) : null}
      </div>
      {invitations.isError ? (
        <div className="px-4 pb-4">
          <ErrorAlert
            message="Sent invitations still work."
            onRetry={() =>
              notifyLoad(
                invitations.refetch({ throwOnError: true }),
                "invitations"
              )
            }
            title="Couldn't load invitations."
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-[720px] max-sm:min-w-0">
            <TableHead
              columns={COLUMNS}
              labels={["Email", "Role", "Invited by", "Status", ""]}
              phone={PHONE_COLUMNS}
              phoneHidden={[1, 2, 4]}
            />
            {invitations.isPending ? (
              <SkeletonRows columns={COLUMNS} count={2} />
            ) : null}
            {list.map((invitation) => (
              <InvitationRow
                canInvite={canInvite}
                invitation={invitation}
                key={invitation.id}
                onChanged={refresh}
                organizationId={organizationId}
              />
            ))}
            {invitations.isSuccess && list.length === 0 ? (
              <div className="border-wz-line-1 text-wz-fg-4 border-t p-4">
                No open invitations.
              </div>
            ) : null}
          </div>
        </div>
      )}
    </SettingsCard>
  );
}
