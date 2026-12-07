"use client";

import { signIn } from "@repo/auth/client";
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
  useAuthAction,
  useFieldIds,
} from "../auth-fields";
import { AuthAlert, AuthHeading } from "../auth-split";
import { DonePanel } from "../done-panel";

const withCallback = (path: string, callbackUrl: string) =>
  `${path}?callbackUrl=${encodeURIComponent(callbackUrl)}`;

export const SignInForm = ({ callbackUrl }: { callbackUrl: string }) => {
  const router = useRouter();
  const id = useFieldIds();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [bad, setBad] = useState<"email" | "password" | null>(null);
  const [welcome, setWelcome] = useState<string | null>(null);
  const { action, error, setError } = useAuthAction(async () => {
    const address = email.trim();
    if (!EMAIL_PATTERN.test(address)) {
      setBad("email");
      throw new Error("Enter a valid email address.");
    }
    if (!password) {
      setBad("password");
      throw new Error("Enter your password.");
    }
    const response = await signIn.email({
      callbackURL: callbackUrl,
      email: address,
      password,
    });
    if (response.error) {
      const code = authErrorCode(response.error);
      if (code === "EMAIL_NOT_VERIFIED") {
        router.push(
          `/verify-email?${new URLSearchParams({ callbackUrl, email: address })}`
        );
        return;
      }
      if (code === "INVALID_EMAIL_OR_PASSWORD") {
        setBad("password");
        setPassword("");
        throw new Error("Email or password is incorrect.");
      }
      throw new Error(
        authErrorMessage(response.error, "Couldn't sign in. Try again.")
      );
    }
    const name = firstName(response.data?.user.name ?? "");
    setWelcome(name ? `Welcome back, ${name}` : "Welcome back");
    // The callback can belong to another app mounted at this origin, so a
    // document navigation loads that app's runtime and fresh session.
    window.location.assign(callbackUrl);
  });
  const edit = () => {
    setBad(null);
    setError(null);
  };

  if (welcome) {
    return <DonePanel href={callbackUrl} title={welcome} />;
  }
  return (
    <>
      <AuthHeading title="Sign in to Wizdek">
        Use the email and password for your Wizloft account.
      </AuthHeading>
      <AuthForm action={action}>
        {error ? <AuthAlert>{error}</AuthAlert> : null}
        <div className="flex flex-col gap-3.5">
          <AuthField id={id("email")} label="Email">
            <AuthInput
              autoComplete="email"
              id={id("email")}
              invalid={bad === "email"}
              onChange={(event) => {
                setEmail(event.target.value);
                edit();
              }}
              placeholder="name@company.com"
              type="email"
              value={email}
            />
          </AuthField>
          <AuthField
            aside={
              authFeatureConfig.passwordReset ? (
                <AuthLink
                  className="text-[12.5px] font-normal"
                  href={
                    email.trim()
                      ? `/forgot-password?${new URLSearchParams({ email: email.trim() })}`
                      : "/forgot-password"
                  }
                >
                  Forgot password?
                </AuthLink>
              ) : null
            }
            id={id("password")}
            label="Password"
          >
            <PasswordInput
              autoComplete="current-password"
              id={id("password")}
              invalid={bad === "password"}
              onChange={(event) => {
                setPassword(event.target.value);
                edit();
              }}
              value={password}
            />
          </AuthField>
        </div>
        <AuthSubmit
          action={action}
          doneLabel="Signed in"
          pendingLabel="Signing in…"
        >
          Sign in
        </AuthSubmit>
      </AuthForm>
      <AuthFootnote>
        New to Wizdek?{" "}
        <AuthLink href={withCallback("/sign-up", callbackUrl)}>
          Create an account
        </AuthLink>
      </AuthFootnote>
    </>
  );
};
