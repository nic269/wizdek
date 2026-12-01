import { ArrowLeft } from "@repo/design-system";
import Link from "next/link";

export const BackToSignIn = () => (
  <Link
    className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 self-start text-sm leading-none font-medium"
    href="/sign-in"
  >
    <ArrowLeft className="size-3.5" />
    Back to sign in
  </Link>
);
