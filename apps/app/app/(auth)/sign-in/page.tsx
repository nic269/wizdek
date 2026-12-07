import { safeAuthCallbackUrl } from "@repo/auth/callback-url";
import { SignInForm } from "./sign-in-form";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const { callbackUrl } = await searchParams;
  return <SignInForm callbackUrl={safeAuthCallbackUrl(callbackUrl)} />;
}
