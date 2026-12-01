import { ArrowLeft } from "@repo/design-system";
import Link from "next/link";
import type { ReactNode } from "react";

/** "← Stores": the way back above a page title. */
export const BackLink = ({
  children,
  href,
}: {
  children: ReactNode;
  href: string;
}) => (
  <Link
    className="text-muted-foreground hover:text-foreground inline-flex items-center gap-[5px] text-sm leading-none font-medium"
    href={href}
  >
    <ArrowLeft className="size-3.5" />
    {children}
  </Link>
);
