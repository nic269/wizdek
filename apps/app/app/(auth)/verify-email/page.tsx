import { safeAuthCallbackUrl } from "@repo/auth/callback-url";
import { authFeatureConfig } from "@repo/config";
import { getMailSenderAddress } from "@repo/mail";
import { notFound } from "next/navigation";
import { VerifyEmailForm } from "./verify-email-form";

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{
    callbackUrl?: string;
    email?: string;
    token?: string;
  }>;
}) {
  if (!authFeatureConfig.requireEmailVerification) {
    notFound();
  }

  const { callbackUrl, email, token } = await searchParams;
  const safeCallbackUrl = safeAuthCallbackUrl(callbackUrl);

  return (
    <VerifyEmailForm
      callbackUrl={safeCallbackUrl}
      email={email ?? ""}
      sender={getMailSenderAddress()}
      token={token ?? ""}
    />
  );
}
