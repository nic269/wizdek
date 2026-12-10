import { Input as InputPrimitive } from "@base-ui/react/input";
import type * as React from "react";

import { cn } from "#lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      className={cn(
        "bg-wz-panel border-wz-border text-wz-fg placeholder:text-wz-fg-5 focus-visible:border-wz-accent aria-invalid:border-wz-red file:text-wz-fg h-8 w-full min-w-0 rounded-[8px] border px-2.5 py-1 text-[13px] transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:shadow-[0_0_0_3px_color-mix(in_srgb,var(--wz-accent)_18%,transparent)] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-45 max-xl:h-10 max-xl:rounded-[10px] max-xl:px-3 max-xl:text-[14px] max-sm:text-[16px]",
        className
      )}
      data-slot="input"
      type={type}
      {...props}
    />
  );
}

export { Input };
