"use client";

import { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "lucide-react";
import * as React from "react";
import { Button } from "#components/ui/button";
import { cn } from "#lib/utils";

function Sheet({ open, ...props }: SheetPrimitive.Root.Props) {
  // A drawer mounted already open needs a closed render for the entrance transition.
  const [ready, setReady] = React.useState(!open);
  React.useEffect(() => {
    if (!ready) {
      setReady(true);
    }
  }, [ready]);
  return (
    <SheetPrimitive.Root data-slot="sheet" open={open && ready} {...props} />
  );
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetPortal({ ...props }: SheetPrimitive.Portal.Props) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />;
}

function SheetOverlay({ className, ...props }: SheetPrimitive.Backdrop.Props) {
  return (
    <SheetPrimitive.Backdrop
      className={cn(
        "bg-overlay fixed inset-0 z-50 transition-opacity duration-250 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none",
        className
      )}
      data-slot="sheet-overlay"
      {...props}
    />
  );
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  ...props
}: SheetPrimitive.Popup.Props & {
  side?: "top" | "right" | "bottom" | "left";
  showCloseButton?: boolean;
}) {
  return (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Popup
        className={cn(
          "bg-wz-surface text-wz-fg fixed z-50 flex flex-col bg-clip-padding text-[14px] transition duration-250 ease-[cubic-bezier(.2,.8,.2,1)] data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none",
          // Bottom, top and left sheets are the mobile menus.
          "data-[side=bottom]:border-wz-border data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=bottom]:data-ending-style:translate-y-full data-[side=bottom]:data-starting-style:translate-y-full",
          "data-[side=top]:border-wz-border data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=top]:data-ending-style:-translate-y-full data-[side=top]:data-starting-style:-translate-y-full",
          "data-[side=left]:border-wz-border data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=left]:data-ending-style:-translate-x-full data-[side=left]:data-starting-style:-translate-x-full data-[side=left]:sm:max-w-sm",
          // The right sheet is the drawer: a floating panel 8px off the edges.
          "data-[side=right]:border-wz-fill data-[side=right]:inset-y-2 data-[side=right]:right-2 data-[side=right]:h-auto data-[side=right]:w-[min(500px,calc(100%-16px))] data-[side=right]:overflow-hidden data-[side=right]:rounded-[14px] data-[side=right]:border data-[side=right]:shadow-[0_24px_60px_-16px_color-mix(in_srgb,var(--wz-shadow)_65%,transparent)] data-[side=right]:data-ending-style:translate-x-6 data-[side=right]:data-starting-style:translate-x-6",
          // Tablet portrait: 420px. Phone: a bottom sheet with a sticky footer.
          "sm:max-lg:data-[side=right]:w-[min(420px,calc(100%-16px))]",
          "max-sm:data-[side=right]:inset-x-0 max-sm:data-[side=right]:top-auto max-sm:data-[side=right]:right-0 max-sm:data-[side=right]:bottom-0 max-sm:data-[side=right]:max-h-[calc(100dvh-24px)] max-sm:data-[side=right]:w-full max-sm:data-[side=right]:rounded-none max-sm:data-[side=right]:rounded-t-[18px] max-sm:data-[side=right]:border-x-0 max-sm:data-[side=right]:border-b-0 max-sm:data-[side=right]:pb-[env(safe-area-inset-bottom)] max-sm:data-[side=right]:data-ending-style:translate-x-0 max-sm:data-[side=right]:data-ending-style:translate-y-full max-sm:data-[side=right]:data-starting-style:translate-x-0 max-sm:data-[side=right]:data-starting-style:translate-y-full",
          className
        )}
        data-side={side}
        data-slot="sheet-content"
        {...props}
      >
        {side === "right" ? (
          <span
            aria-hidden="true"
            className="bg-wz-fill mx-auto mt-2 h-1 w-9 flex-none rounded-[2px] sm:hidden"
          />
        ) : null}
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close
            data-slot="sheet-close"
            render={
              <Button
                className="absolute top-3.5 right-3.5 size-[30px] max-xl:size-10 max-sm:top-5"
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Popup>
    </SheetPortal>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "border-wz-line-2 flex shrink-0 flex-col gap-1 border-b px-[18px] pt-[18px] pr-[60px] pb-3.5",
        className
      )}
      data-slot="sheet-header"
      {...props}
    />
  );
}

/** The scrolling middle of a drawer, between its header and footer. */
function SheetBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto p-[18px]",
        className
      )}
      data-slot="sheet-body"
      {...props}
    />
  );
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "border-wz-line-2 mt-auto flex shrink-0 items-center justify-end gap-2 border-t px-[18px] py-3.5",
        className
      )}
      data-slot="sheet-footer"
      {...props}
    />
  );
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      className={cn(
        "text-wz-fg m-0 text-[16px] leading-[1.3] font-semibold",
        className
      )}
      data-slot="sheet-title"
      {...props}
    />
  );
}

function SheetDescription({
  className,
  ...props
}: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      className={cn("text-wz-fg-3 m-0 text-[13px]", className)}
      data-slot="sheet-description"
      {...props}
    />
  );
}

export {
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
};
