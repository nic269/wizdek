import { authFeatureConfig } from "@repo/config";
import { notFound } from "next/navigation";
import { ForgotPasswordForm } from "./password-recovery-form";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  if (!authFeatureConfig.passwordReset) {
    notFound();
  }
  const { email } = await searchParams;
  return <ForgotPasswordForm email={email ?? ""} />;
}
