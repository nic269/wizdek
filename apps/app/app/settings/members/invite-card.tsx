"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  ActionButton,
  Input,
  toast,
  UserPlus,
  useAction,
} from "@repo/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { OptionSelect } from "../../lib/option-select";
import type { Role } from "../people";
import { CardHeading, FieldError, SettingsCard } from "../settings-ui";
import { invitationsKey } from "./invitations-table";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Invites someone by email. People who may assign roles pick one; others
 * invite as Member, which is what an invitation grants by default.
 */
export function InviteCard({
  organizationId,
  roles,
}: {
  organizationId: string;
  /** The roles the viewer may hand out, or null to invite as Member. */
  roles: readonly Role[] | null;
}) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [touched, setTouched] = useState(false);
  const member = roles?.find((role) => role.isSystem && role.name === "Member");
  const [roleId, setRoleId] = useState<string | null>(null);
  const chosen = roleId ?? member?.id ?? null;
  const address = email.trim();
  const valid = EMAIL_PATTERN.test(address);
  const send = useAction({
    failure: (cause) => ({
      description: getApiErrorMessage(cause, "Try again."),
      title: "Couldn't send the invitation",
    }),
    onDone: ({ data }) => {
      setEmail("");
      setTouched(false);
      queryClient.invalidateQueries({
        queryKey: invitationsKey(organizationId),
      });
      if (data.delivery === "failed") {
        toast.error(`The email to ${data.email} didn't send`, {
          action: {
            label: "Copy link",
            onClick: () => {
              navigator.clipboard.writeText(data.acceptUrl).catch(() => {
                toast.error("Couldn't copy the link");
              });
            },
          },
          description:
            "The invitation is ready. Copy its link and send it yourself.",
        });
      }
    },
    run: () =>
      apiClient.organizations.invitations.create({
        email: address,
        organizationId,
        ...(roles && chosen && chosen !== member?.id ? { roleId: chosen } : {}),
      }),
  });
  const error = touched && !valid ? "Enter an email address." : null;
  // Checks the address before sending, from the button and from Enter.
  const submit = {
    ...send,
    trigger: async () => {
      setTouched(true);
      if (valid) {
        await send.trigger();
      }
    },
  };
  return (
    <SettingsCard
      className="flex flex-col gap-3.5 p-[18px]"
      labelledBy="invite-title"
    >
      <CardHeading
        description="They get an email with a link that works for 7 days. You can also copy the link and send it yourself."
        id="invite-title"
        title="Invite a member"
      />
      <form
        className="grid items-start gap-2 sm:grid-cols-[1fr_160px_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          submit.trigger();
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Input
            aria-invalid={error ? true : undefined}
            aria-label="Email address"
            autoComplete="off"
            className="h-9"
            onBlur={() => setTouched(address.length > 0)}
            onChange={(event) => setEmail(event.target.value)}
            // The role select's hidden input stops Enter submitting the form.
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                submit.trigger();
              }
            }}
            placeholder="name@company.com"
            type="email"
            value={email}
          />
          {error ? <FieldError>{error}</FieldError> : null}
        </div>
        <OptionSelect
          aria-label="Role"
          className="h-9"
          disabled={!roles}
          onValueChange={setRoleId}
          options={
            roles
              ? roles.map((role) => ({ label: role.name, value: role.id }))
              : [{ label: "Member", value: "member" }]
          }
          value={chosen ?? "member"}
        />
        <ActionButton
          action={submit}
          className="h-9 min-w-[130px]"
          doneLabel="Invited"
          pendingLabel="Sending…"
        >
          <UserPlus aria-hidden="true" />
          Send invite
        </ActionButton>
      </form>
    </SettingsCard>
  );
}
