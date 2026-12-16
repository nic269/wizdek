"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";

import { cn } from "#lib/utils";

function Switch({
  className,
  size = "default",
  ...props
}: SwitchPrimitive.Root.Props & {
  size?: "sm" | "default";
}) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "peer focus-visible:border-ring focus-visible:ring-ring/15 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-checked:bg-primary data-unchecked:bg-input dark:data-unchecked:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 relative inline-flex shrink-0 items-center rounded-full border-2 border-transparent transition-colors outline-none after:absolute after:inset-x-0 after:-inset-y-1 after:rounded-full focus-visible:ring-3 aria-invalid:ring-3 data-disabled:cursor-not-allowed data-disabled:opacity-50 max-xl:after:-inset-y-2.5",
        size === "sm" ? "h-[18px] w-[30px]" : "h-[20px] w-[34px]",
        className
      )}
      data-size={size}
      data-slot="switch"
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "bg-background dark:data-checked:bg-primary-foreground dark:data-unchecked:bg-foreground pointer-events-none block shrink-0 rounded-full shadow-xs transition-transform motion-reduce:transition-none",
          size === "sm"
            ? "size-[14px] data-checked:translate-x-[12px] rtl:data-checked:-translate-x-[12px]"
            : "size-[16px] data-checked:translate-x-[14px] rtl:data-checked:-translate-x-[14px]"
        )}
        data-slot="switch-thumb"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
