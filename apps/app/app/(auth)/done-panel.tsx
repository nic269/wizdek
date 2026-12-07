import { LoaderCircle } from "@repo/design-system";
import { AuthLink } from "./auth-fields";
import { AuthHeading } from "./auth-split";

/** What a finished sign-in shows while the app opens. */
export const DonePanel = ({ href, title }: { href: string; title: string }) => (
  <div className="wz-up flex flex-col items-start gap-[18px]" role="status">
    <LoaderCircle aria-hidden="true" className="size-[22px] animate-spin" />
    <AuthHeading title={title}>Opening your dashboard…</AuthHeading>
    <AuthLink className="text-[13px]" href={href}>
      Open the dashboard now
    </AuthLink>
  </div>
);
