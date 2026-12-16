"use client";

import { cn, NavTabs } from "@repo/design-system";
import Link from "next/link";

/**
 * Editor and Runs of one flow. Wider screens show them in the header; phones
 * show them on the page as Steps and Runs, under the back button.
 */
export function FlowSections({
  current,
  flowId,
  phone = false,
}: {
  current: "editor" | "runs";
  flowId: string;
  phone?: boolean;
}) {
  return (
    <NavTabs
      aria-label="Flow sections"
      className={cn(phone && "w-full")}
      linkComponent={Link}
      tabs={[
        {
          current: current === "editor",
          href: `/flows/${flowId}`,
          key: "editor",
          label: phone ? "Steps" : "Editor",
        },
        {
          current: current === "runs",
          href: `/flows/${flowId}/runs`,
          key: "runs",
          label: "Runs",
        },
      ]}
      variant="header"
    />
  );
}
