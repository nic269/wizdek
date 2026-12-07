"use client";

import { authClient } from "@repo/auth/client";
import {
  BadgeCheck,
  Button,
  buttonVariants,
  Clock,
  LoaderCircle,
  Mail,
} from "@repo/design-system";
import Link from "next/link";
import { useEffect, useState } from "react";
import { authErrorCode, authErrorMessage, EMAIL_PATTERN } from "../auth-errors";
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

const COOLDOWN_SECONDS = 30;
const FULL = "h-10 w-full rounded-[9px] text-sm font-medium";

const sendLink = async (email: string, callbackUrl: string) => {
  const response = await authClient.sendVerificationEmail({
    callbackURL: callbackUrl,
    email,
  });
  if (response.error) {
    throw new Error(
      authErrorMessage(response.error, "Couldn't send the email. Try again.")
    );
  }
};

export const VerifyEmailForm = ({
  callbackUrl,
  email,
  sender,
  token,
}: {
  callbackUrl: string;
  email: string;
  sender: string | null;
  token: string;
}) => {
  if (token) {
    return <TokenVerificationPanel callbackUrl={callbackUrl} token={token} />;
  }
  if (!email) {
    return <SendLinkPanel callbackUrl={callbackUrl} />;
  }
  return (
    <CheckInboxPanel callbackUrl={callbackUrl} email={email} sender={sender} />
  );
};

type Outcome = "verifying" | "verified" | "expired" | "invalid";

/** Opening the link from the email: verifying, then verified or not. */
const TokenVerificationPanel = ({
  callbackUrl,
  token,
}: {
  callbackUrl: string;
  token: string;
}) => {
  const [outcome, setOutcome] = useState<Outcome>("verifying");

  useEffect(() => {
    let cancelled = false;
    const verify = async () => {
      // Without a callback URL the server answers with JSON instead of a
      // redirect, so a bad or expired token comes back as an error.
      const response = await authClient.verifyEmail({ query: { token } });
      if (cancelled) {
        return;
      }
      if (response.error) {
        setOutcome(
          authErrorCode(response.error) === "TOKEN_EXPIRED"
            ? "expired"
            : "invalid"
        );
        return;
      }
      setOutcome("verified");
    };
    verify().catch(() => {
      if (!cancelled) {
        setOutcome("invalid");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (outcome === "verifying") {
    return (
      <div className="text-wz-fg-3 flex items-center gap-2.5" role="status">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        Verifying your email…
      </div>
    );
  }
  if (outcome === "verified") {
    return (
      <>
        <AuthIcon tone="green">
          <BadgeCheck />
        </AuthIcon>
        <AuthHeading title="Email verified">
          You’re all set. Next, set up an organization or join one you were
          invited to.
        </AuthHeading>
        <Link
          className={buttonVariants({ className: FULL })}
          href={callbackUrl}
        >
          Continue
        </Link>
      </>
    );
  }
  return (
    <>
      <AuthIcon tone="amber">
        <Clock />
      </AuthIcon>
      <AuthHeading
        title={
          outcome === "expired"
            ? "This link has expired"
            : "This link isn’t valid"
        }
      >
        Verification links work once and for 24 hours. Send a new one to your
        email.
      </AuthHeading>
      <SendLinkFields callbackUrl={callbackUrl} label="Send a new link" />
      <AuthFootnote>
        <AuthLink href="/sign-in">Back to sign in</AuthLink>
      </AuthFootnote>
    </>
  );
};

/** Asks for an email and sends a verification link to it. */
const SendLinkFields = ({
  callbackUrl,
  label,
}: {
  callbackUrl: string;
  label: string;
}) => {
  const id = useFieldIds();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState("");
  const { action, error, setError } = useAuthAction(async () => {
    const address = email.trim();
    if (!EMAIL_PATTERN.test(address)) {
      throw new Error("Enter a valid email address.");
    }
    await sendLink(address, callbackUrl);
    setSent(address);
  });
  if (sent) {
    return (
      <p className="text-wz-fg-3 m-0">
        A new link is on its way to{" "}
        <strong className="text-wz-fg font-medium">{sent}</strong>.
      </p>
    );
  }
  return (
    <AuthForm action={action}>
      {error ? <AuthAlert>{error}</AuthAlert> : null}
      <AuthField id={id("email")} label="Email">
        <AuthInput
          autoComplete="email"
          id={id("email")}
          onChange={(event) => {
            setEmail(event.target.value);
            setError(null);
          }}
          placeholder="name@company.com"
          type="email"
          value={email}
        />
      </AuthField>
      <AuthSubmit action={action} doneLabel="Sent" pendingLabel="Sending…">
        {label}
      </AuthSubmit>
    </AuthForm>
  );
};

/** Opened without an email: ask for one. */
const SendLinkPanel = ({ callbackUrl }: { callbackUrl: string }) => (
  <>
    <AuthHeading title="Verify your email">
      Enter your account email and we’ll send a link to confirm it.
    </AuthHeading>
    <SendLinkFields callbackUrl={callbackUrl} label="Send verification link" />
    <AuthFootnote>
      <AuthLink href="/sign-in">Back to sign in</AuthLink>
    </AuthFootnote>
  </>
);

/** After sign-up: the link is on its way, with a way to send another. */
const CheckInboxPanel = ({
  callbackUrl,
  email,
  sender,
}: {
  callbackUrl: string;
  email: string;
  sender: string | null;
}) => {
  const [phase, setPhase] = useState<"idle" | "sending" | "wait">("idle");
  const [left, setLeft] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (phase !== "wait") {
      return;
    }
    if (left <= 0) {
      setPhase("idle");
      return;
    }
    const timer = window.setTimeout(() => setLeft((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left, phase]);

  const resend = async () => {
    setError(null);
    setPhase("sending");
    try {
      await sendLink(email, callbackUrl);
      setLeft(COOLDOWN_SECONDS);
      setPhase("wait");
    } catch (cause) {
      setPhase("idle");
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  return (
    <>
      <AuthIcon tone="neutral">
        <Mail />
      </AuthIcon>
      <AuthHeading title="Check your inbox">
        We sent a verification link to <strong>{email}</strong>. Open it on this
        device to finish creating your account. The link works for 24 hours.
      </AuthHeading>
      {error ? <AuthAlert>{error}</AuthAlert> : null}
      <div className="flex flex-col gap-2.5">
        <Button
          aria-busy={phase === "sending" || undefined}
          className={FULL}
          disabled={phase !== "idle"}
          onClick={resend}
          variant="secondary"
        >
          {phase === "idle" ? (
            <span className="wz-swap">Resend email</span>
          ) : null}
          {phase === "sending" ? (
            <span className="wz-swap">
              <LoaderCircle
                aria-hidden="true"
                className="size-[15px] animate-spin"
              />
              Sending…
            </span>
          ) : null}
          {phase === "wait" ? (
            <span className="wz-swap text-wz-fg-3" role="status">
              Sent · resend in {left} s
            </span>
          ) : null}
        </Button>
        <Link
          className={buttonVariants({
            className: `${FULL} text-wz-fg-3`,
            variant: "ghost",
          })}
          href={`/sign-up?callbackUrl=${encodeURIComponent(callbackUrl)}`}
        >
          Use a different email
        </Link>
      </div>
      <p className="text-wz-fg-4 m-0 text-[12.5px]">
        {sender
          ? `Can’t find it? Check spam, or ask your IT team to allow mail from ${sender}.`
          : "Can’t find it? Check your spam folder."}
      </p>
    </>
  );
};
