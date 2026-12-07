"use client";

import { authClient } from "@repo/auth/client";
import { buttonVariants, Mail } from "@repo/design-system";
import Link from "next/link";
import { useState } from "react";
import { authErrorMessage, EMAIL_PATTERN, QuietStop } from "../auth-errors";
import {
  AuthField,
  AuthFootnote,
  AuthForm,
  AuthInput,
  AuthLink,
  AuthSubmit,
  useAuthAction,
  useFieldIds,
} from "../auth-fields";
import { AuthAlert, AuthHeading, AuthIcon } from "../auth-split";

export const ForgotPasswordForm = ({ email: initial }: { email: string }) => {
  const id = useFieldIds();
  const [email, setEmail] = useState(initial);
  const [bad, setBad] = useState(false);
  const [sent, setSent] = useState("");
  const { action, error, setError } = useAuthAction(async () => {
    const address = email.trim();
    if (!EMAIL_PATTERN.test(address)) {
      setBad(true);
      throw new QuietStop();
    }
    const response = await authClient.requestPasswordReset({
      email: address,
      // Absolute: the server resolves a relative path against the API origin.
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (response.error) {
      throw new Error(
        authErrorMessage(response.error, "Couldn't send the link. Try again.")
      );
    }
    setSent(address);
  });

  if (sent) {
    return (
      <>
        <AuthIcon tone="neutral">
          <Mail />
        </AuthIcon>
        <AuthHeading title="Check your inbox">
          If an account exists for <strong>{sent}</strong>, a reset link is on
          its way. It works for 1 hour.
        </AuthHeading>
        <Link
          className={buttonVariants({
            className: "h-10 w-full rounded-[9px] text-sm font-medium",
            variant: "secondary",
          })}
          href="/sign-in"
        >
          Back to sign in
        </Link>
      </>
    );
  }
  return (
    <>
      <AuthHeading title="Reset your password">
        Enter your account email and we’ll send you a link to choose a new
        password.
      </AuthHeading>
      <AuthForm action={action}>
        {error ? <AuthAlert>{error}</AuthAlert> : null}
        <AuthField
          hint={bad ? "Enter a valid email address." : undefined}
          id={id("email")}
          label="Email"
        >
          <AuthInput
            aria-describedby={bad ? `${id("email")}-hint` : undefined}
            autoComplete="email"
            id={id("email")}
            invalid={bad}
            onChange={(event) => {
              setEmail(event.target.value);
              setBad(false);
              setError(null);
            }}
            placeholder="name@company.com"
            type="email"
            value={email}
          />
        </AuthField>
        <AuthSubmit action={action} doneLabel="Sent" pendingLabel="Sending…">
          Send reset link
        </AuthSubmit>
      </AuthForm>
      <AuthFootnote>
        <AuthLink href="/sign-in">Back to sign in</AuthLink>
      </AuthFootnote>
    </>
  );
};
