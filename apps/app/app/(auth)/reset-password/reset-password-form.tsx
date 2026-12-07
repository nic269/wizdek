"use client";

import { authClient } from "@repo/auth/client";
import { buttonVariants, Check, Clock } from "@repo/design-system";
import Link from "next/link";
import { useState } from "react";
import { authErrorCode, authErrorMessage, QuietStop } from "../auth-errors";
import {
  AuthField,
  AuthFootnote,
  AuthForm,
  AuthLink,
  AuthSubmit,
  PasswordInput,
  StrengthMeter,
  useAuthAction,
  useFieldIds,
} from "../auth-fields";
import { AuthAlert, AuthHeading, AuthIcon } from "../auth-split";
import { passwordStrength } from "../password-strength";

const FULL = "h-10 w-full rounded-[9px] text-sm font-medium";

/** A reset link that's missing, used or past its hour. */
const ExpiredLink = () => (
  <>
    <AuthIcon tone="amber">
      <Clock />
    </AuthIcon>
    <AuthHeading title="This link has expired">
      Reset links work once and for 1 hour. Request a new one and use the latest
      email.
    </AuthHeading>
    <Link
      className={buttonVariants({ className: FULL })}
      href="/forgot-password"
    >
      Send a new link
    </Link>
    <AuthFootnote>
      <AuthLink href="/sign-in">Back to sign in</AuthLink>
    </AuthFootnote>
  </>
);

const Updated = () => (
  <>
    <AuthIcon tone="green">
      <Check />
    </AuthIcon>
    <AuthHeading title="Password updated">
      You were signed out on your other devices. Sign in with the new password.
    </AuthHeading>
    <Link className={buttonVariants({ className: FULL })} href="/sign-in">
      Sign in
    </Link>
  </>
);

export const ResetPasswordForm = ({
  email,
  token,
}: {
  /** The account the link belongs to; null when the link no longer works. */
  email: string | null;
  token: string;
}) => {
  const id = useFieldIds();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [tried, setTried] = useState(false);
  const [state, setState] = useState<"form" | "expired" | "updated">(
    email && token ? "form" : "expired"
  );
  const mismatch = tried && confirm !== password;
  const { action, error, setError } = useAuthAction(async () => {
    setTried(true);
    if (!passwordStrength(password).enough) {
      throw new Error(
        "Choose a stronger password: at least 10 characters with a number or a symbol."
      );
    }
    if (confirm !== password) {
      throw new QuietStop();
    }
    const response = await authClient.resetPassword({
      newPassword: password,
      token,
    });
    if (response.error) {
      if (authErrorCode(response.error) === "INVALID_TOKEN") {
        setState("expired");
        return;
      }
      throw new Error(
        authErrorMessage(response.error, "Couldn't update the password.")
      );
    }
    setState("updated");
  });

  if (state === "expired") {
    return <ExpiredLink />;
  }
  if (state === "updated") {
    return <Updated />;
  }
  return (
    <>
      <AuthHeading title="Choose a new password">
        For <strong>{email}</strong>. You’ll be signed out everywhere else.
      </AuthHeading>
      <AuthForm action={action}>
        {error ? <AuthAlert>{error}</AuthAlert> : null}
        <div className="flex flex-col gap-3.5">
          <AuthField id={id("password")} label="New password">
            <PasswordInput
              autoComplete="new-password"
              id={id("password")}
              invalid={tried && !passwordStrength(password).enough}
              maxLength={128}
              onChange={(event) => {
                setPassword(event.target.value);
                setTried(false);
                setError(null);
              }}
              placeholder="At least 10 characters"
              value={password}
            />
          </AuthField>
          <StrengthMeter password={password} />
          <AuthField
            hint={mismatch ? "Passwords don’t match." : undefined}
            id={id("confirm")}
            label="Confirm password"
          >
            <PasswordInput
              aria-describedby={mismatch ? `${id("confirm")}-hint` : undefined}
              autoComplete="new-password"
              id={id("confirm")}
              invalid={mismatch}
              maxLength={128}
              onChange={(event) => {
                setConfirm(event.target.value);
                setTried(false);
              }}
              value={confirm}
            />
          </AuthField>
        </div>
        <AuthSubmit
          action={action}
          doneLabel="Updated"
          pendingLabel="Updating…"
        >
          Update password
        </AuthSubmit>
      </AuthForm>
    </>
  );
};
