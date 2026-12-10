"use client";

import {
  CircleCheckIcon,
  CircleXIcon,
  InfoIcon,
  Loader2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

/**
 * The toast stack: top centre, so it never covers a drawer's footer or a
 * dock, 360px, icon, title, description and an optional action under them,
 * with a dismiss button. On phones it spans the width less 8px a side and
 * starts under the 52px top bar, so it never covers the organization tile
 * or the search button.
 */
const Toaster = ({ theme: themeProp, ...props }: ToasterProps) => {
  const { theme } = useTheme();
  const resolvedTheme =
    themeProp ??
    (theme === "light" || theme === "dark" || theme === "system"
      ? theme
      : "system");

  return (
    <Sonner
      closeButton
      duration={5000}
      icons={{
        error: <CircleXIcon className="text-wz-red-2 size-[18px]" />,
        info: <InfoIcon className="text-wz-accent-2 size-[18px]" />,
        loading: (
          <Loader2Icon className="text-wz-accent-2 size-[18px] animate-spin" />
        ),
        success: <CircleCheckIcon className="text-wz-green-2 size-[18px]" />,
        warning: <TriangleAlertIcon className="text-wz-amber size-[18px]" />,
      }}
      mobileOffset={{ left: 8, right: 8, top: 60 }}
      offset={20}
      position="top-center"
      style={{ "--width": "360px" } as React.CSSProperties}
      theme={resolvedTheme}
      toastOptions={{
        classNames: {
          actionButton:
            "col-start-2 row-start-2 mt-2 justify-self-start h-7 rounded-[7px] border border-wz-border bg-wz-surface px-2.5 text-[13px] text-wz-fg hover:bg-wz-hover hover:border-wz-border-3",
          closeButton:
            "col-start-3 row-start-1 !static !grid !size-6 place-items-center !rounded-[5px] !border-0 !bg-transparent !text-wz-fg-3 !transform-none hover:!bg-wz-hover hover:!text-wz-fg [&_svg]:size-3.5",
          content: "col-start-2 row-start-1 flex min-w-0 flex-col gap-0.5",
          description: "text-[13px] text-wz-fg-3",
          icon: "relative col-start-1 row-start-1 mt-px !m-0 !size-[18px]",
          title: "font-medium text-wz-fg",
          toast:
            "grid grid-cols-[18px_minmax(0,1fr)_24px] items-start gap-x-3 rounded-[12px] border border-wz-border bg-wz-raised py-3.5 pr-3 pl-3.5 font-sans text-[14px] leading-[1.45] text-wz-fg shadow-[0_16px_40px_color-mix(in_srgb,var(--wz-shadow)_55%,transparent)]",
        },
        unstyled: true,
      }}
      {...props}
    />
  );
};

export { Toaster };
