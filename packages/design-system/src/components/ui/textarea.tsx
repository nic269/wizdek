import type * as React from "react";

import { cn } from "#lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "bg-wz-panel border-wz-border text-wz-fg placeholder:text-wz-fg-5 focus-visible:border-wz-accent aria-invalid:border-wz-red flex field-sizing-content min-h-16 w-full rounded-[8px] border px-2.5 py-2 text-[13px] transition-colors outline-none focus-visible:shadow-[0_0_0_3px_color-mix(in_srgb,var(--wz-accent)_18%,transparent)] disabled:cursor-not-allowed disabled:opacity-45 max-xl:rounded-[10px] max-xl:px-3 max-xl:text-[14px] max-sm:text-[16px]",
        className
      )}
      data-slot="textarea"
      {...props}
    />
  );
}

export { Textarea };
