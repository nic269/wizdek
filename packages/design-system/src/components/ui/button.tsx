import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "#lib/utils";

const buttonVariants = cva(
  "group/button focus-visible:outline-wz-accent aria-invalid:border-wz-red inline-flex shrink-0 items-center justify-center rounded-[8px] border bg-clip-padding text-[13px] font-medium whitespace-nowrap outline-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:not-aria-busy:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[15px]",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      // Below 1280px controls take the touch scale: 40px buttons and icon
      // buttons, 32px small ones and chips.
      size: {
        // Page headers and forms.
        default:
          "h-8 gap-1.5 px-3 max-xl:h-10 max-xl:rounded-[10px] max-xl:px-3.5 max-xl:text-[14px]",
        icon: "size-8 max-xl:size-10 max-xl:rounded-[10px]",
        "icon-lg": "size-9 max-xl:size-10 max-xl:rounded-[10px]",
        "icon-sm": "size-7 rounded-[7px] max-xl:size-8 max-xl:rounded-[8px]",
        "icon-xs":
          "size-6 rounded-[6px] max-xl:size-8 max-xl:rounded-[8px] [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-2 px-3.5 max-xl:h-10 max-xl:rounded-[10px] max-xl:text-[14px]",
        // Toolbars and table rows.
        sm: "h-7 gap-1.5 px-2.5 text-[12.5px] max-xl:h-8 max-xl:px-3 max-xl:text-[13px] [&_svg:not([class*='size-'])]:size-3.5",
        // Compact controls.
        xs: "h-6 gap-1 rounded-[7px] px-2 text-[12px] max-xl:h-8 max-xl:rounded-[8px] max-xl:px-2.5 max-xl:text-[13px] [&_svg:not([class*='size-'])]:size-3.5",
      },
      variant: {
        // A destructive action that still needs a confirm: red text on the secondary button.
        destructive:
          "border-wz-border bg-wz-surface text-wz-red-3 hover:border-wz-border-3 hover:bg-wz-hover",
        // The confirm of a destructive action.
        danger:
          "border-wz-red-btn-border bg-wz-red-btn hover:bg-wz-red-btn-hover text-white",
        // The one primary action of a view: white in dark, ink in light.
        default:
          "border-wz-pri bg-wz-pri text-wz-on-pri hover:border-wz-pri-hover hover:bg-wz-pri-hover",
        ghost:
          "text-wz-fg-3 hover:bg-wz-hover hover:text-wz-fg aria-expanded:bg-wz-hover aria-expanded:text-wz-fg border-transparent bg-transparent",
        link: "text-wz-accent-2 hover:text-wz-accent-3 h-auto border-transparent bg-transparent px-0",
        outline:
          "border-wz-border bg-wz-surface text-wz-fg hover:border-wz-border-3 hover:bg-wz-hover aria-expanded:bg-wz-hover",
        secondary:
          "border-wz-border bg-wz-surface text-wz-fg hover:border-wz-border-3 hover:bg-wz-hover aria-expanded:bg-wz-hover",
      },
    },
  }
);

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      className={cn(buttonVariants({ className, size, variant }))}
      data-slot="button"
      {...props}
    />
  );
}

export { Button, buttonVariants };
