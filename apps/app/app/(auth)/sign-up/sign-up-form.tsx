"use client";

import { signUp } from "@repo/auth/client";
import { authFeatureConfig } from "@repo/config";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  authErrorCode,
  authErrorMessage,
  EMAIL_PATTERN,
  firstName,
} from "../auth-errors";
import {
  AuthField,
  AuthFootnote,
  AuthForm,
  AuthInput,
  AuthLink,
  AuthSubmit,
  PasswordInput,
  StrengthMeter,
  useAuthAction,
  useFieldIds,
} from "../auth-fields";
import { AuthAlert, AuthHeading } from "../auth-split";
import { DonePanel } from "../done-panel";
import { passwordStrength } from "../password-strength";

const TAKEN = new Set([
  "USER_ALREADY_EXISTS",
  "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
]);

export const SignUpForm = ({ callbackUrl }: { callbackUrl: string }) => {
  const router = useRouter();
  const id = useFieldIds();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const [welcome, setWelcome] = useState<string | null>(null);
  const badName = tried && !name.trim();
  const badEmail = tried && !EMAIL_PATTERN.test(email.trim());
  const badPassword = tried && !passwordStrength(password).enough;

  const { action, error, setError } = useAuthAction(async () => {
    setTried(true);
    const address = email.trim();
    if (!name.trim()) {
      throw new Error("Enter your name.");
    }
    if (!EMAIL_PATTERN.test(address)) {
      throw new Error("Enter a valid work email.");
    }
    if (!passwordStrength(password).enough) {
      throw new Error(
        "Choose a stronger password: at least 10 characters with a number or a symbol."
      );
    }
    const response = await signUp.email({
      callbackURL: callbackUrl,
      email: address,
      name: name.trim(),
      password,
    });
    if (response.error) {
      throw new Error(
        TAKEN.has(authErrorCode(response.error))
          ? "An account already uses this email. Sign in instead, or reset the password."
          : authErrorMessage(
              response.error,
              "Couldn't create the account. Try again."
            )
      );
    }
    if (authFeatureConfig.requireEmailVerification) {
      router.push(
        `/verify-email?${new URLSearchParams({ callbackUrl, email: address })}`
      );
      return;
    }
    setWelcome(`Welcome, ${firstName(name)}`);
    window.location.assign(callbackUrl);
  });
  const edit = () => setError(null);

  if (welcome) {
    return <DonePanel href={callbackUrl} title={welcome} />;
  }
  return (
    <>
      <AuthHeading title="Create your account">
        You will set up or join an organization next.
      </AuthHeading>
      <AuthForm action={action}>
        {error ? <AuthAlert>{error}</AuthAlert> : null}
        <div className="flex flex-col gap-3.5">
          <AuthField id={id("name")} label="Name">
            <AuthInput
              autoComplete="name"
              id={id("name")}
              invalid={badName}
              maxLength={80}
              onChange={(event) => {
                setName(event.target.value);
                edit();
              }}
              placeholder="Your name"
              value={name}
            />
          </AuthField>
          <AuthField id={id("email")} label="Work email">
            <AuthInput
              autoComplete="email"
              id={id("email")}
              invalid={badEmail}
              onChange={(event) => {
                setEmail(event.target.value);
                edit();
              }}
              placeholder="name@company.com"
              type="email"
              value={email}
            />
          </AuthField>
          <AuthField id={id("password")} label="Password">
            <PasswordInput
              autoComplete="new-password"
              id={id("password")}
              invalid={badPassword}
              maxLength={128}
              onChange={(event) => {
                setPassword(event.target.value);
                edit();
              }}
              placeholder="At least 10 characters"
              value={password}
            />
          </AuthField>
          <StrengthMeter password={password} />
        </div>
        <AuthSubmit
          action={action}
          doneLabel="Account created"
          pendingLabel="Creating account…"
        >
          Create account
        </AuthSubmit>
      </AuthForm>
      <AuthFootnote>
        Already have an account?{" "}
        <AuthLink
          href={`/sign-in?callbackUrl=${encodeURIComponent(callbackUrl)}`}
        >
          Sign in
        </AuthLink>
      </AuthFootnote>
    </>
  );
};
