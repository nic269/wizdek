import { safeAuthCallbackUrl } from "@repo/auth/callback-url";
import { SignUpForm } from "./sign-up-form";

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const { callbackUrl } = await searchParams;
  return <SignUpForm callbackUrl={safeAuthCallbackUrl(callbackUrl)} />;
}
