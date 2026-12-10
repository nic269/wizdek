"use client";

import { signOut } from "@repo/auth/client";
import {
  type AppShellPlacement,
  cn,
  Ellipsis,
  Monitor,
  Moon,
  Power,
  RAIL_BUTTON,
  SHELL_POPUP,
  Sun,
  toast,
  User,
  useTheme,
} from "@repo/design-system";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@repo/design-system/components/ui/popover";
import Link from "next/link";
import { type ReactNode, useState } from "react";

const THEMES = [
  { icon: <Moon />, id: "dark", label: "Dark" },
  { icon: <Sun />, id: "light", label: "Light" },
  { icon: <Monitor />, id: "system", label: "System" },
] as const;

const ITEM =
  "flex w-full items-center gap-2.5 rounded-[8px] border-0 bg-transparent px-2 py-[7px] text-left text-[13px] text-wz-fg no-underline outline-none hover:bg-wz-active focus-visible:bg-wz-active disabled:opacity-45";

const Divider = () => (
  <span aria-hidden="true" className="bg-wz-active mx-0.5 my-1 h-px" />
);

const UserTile = () => (
  <span
    aria-hidden="true"
    className="border-wz-border bg-wz-raised text-wz-fg-2 grid size-7 flex-none place-items-center rounded-[8px] border"
  >
    <User className="size-[15px] stroke-[1.75]" />
  </span>
);

/** Dark, Light or System, with labels, for the phone's account sheet. */
const SheetThemeRow = () => {
  const { setTheme, theme } = useTheme();
  const index = Math.max(
    0,
    THEMES.findIndex(({ id }) => id === (theme ?? "dark"))
  );
  return (
    <div className="flex min-h-[52px] items-center gap-3 px-2.5">
      <span className="flex-1">Theme</span>
      <fieldset
        aria-label="Theme"
        className="border-wz-border bg-wz-inset relative m-0 inline-grid min-w-0 auto-cols-[76px] grid-flow-col rounded-[10px] border p-0.5"
      >
        <span
          aria-hidden="true"
          className="wz-thumb bg-wz-thumb absolute top-0.5 bottom-0.5 left-0.5 w-[76px] rounded-[8px] shadow-[inset_0_0_0_1px_var(--wz-thumb-ring)]"
          style={{ transform: `translateX(${index * 100}%)` }}
        />
        {THEMES.map((option, position) => (
          <button
            aria-pressed={position === index}
            className={cn(
              "focus-visible:ring-wz-accent relative inline-flex h-8 items-center justify-center gap-1.5 rounded-[8px] border-0 bg-transparent p-0 text-[12.5px] outline-none focus-visible:ring-2 [&_svg]:size-3.5 [&_svg]:stroke-[1.75]",
              position === index ? "text-wz-fg" : "text-wz-fg-4"
            )}
            key={option.id}
            onClick={() => setTheme(option.id)}
            type="button"
          >
            {option.icon}
            {option.label}
          </button>
        ))}
      </fieldset>
    </div>
  );
};

/** Dark, Light or System, as a segmented control with a sliding thumb. */
const ThemeRow = () => {
  const { setTheme, theme } = useTheme();
  const index = Math.max(
    0,
    THEMES.findIndex(({ id }) => id === (theme ?? "dark"))
  );
  return (
    <div className="text-wz-fg flex items-center gap-2.5 py-[3px] pr-1 pl-2 text-[13px]">
      <span className="flex-1">Theme</span>
      <fieldset
        aria-label="Theme"
        className="border-wz-border bg-wz-inset relative m-0 inline-grid min-w-0 auto-cols-[28px] grid-flow-col rounded-[8px] border p-0.5"
      >
        <span
          aria-hidden="true"
          className="wz-thumb bg-wz-thumb absolute top-0.5 bottom-0.5 left-0.5 w-7 rounded-[6px] shadow-[inset_0_0_0_1px_var(--wz-thumb-ring)]"
          style={{ transform: `translateX(${index * 100}%)` }}
        />
        {THEMES.map((option, position) => (
          <button
            aria-label={option.label}
            aria-pressed={position === index}
            className={cn(
              "wz-tip focus-visible:ring-wz-accent relative grid h-6 place-items-center rounded-[6px] border-0 bg-transparent p-0 outline-none focus-visible:ring-2 [&_svg]:size-3.5 [&_svg]:stroke-[1.75]",
              position === index
                ? "text-wz-fg"
                : "text-wz-fg-4 hover:text-wz-fg"
            )}
            key={option.id}
            onClick={() => setTheme(option.id)}
            type="button"
          >
            {option.icon}
          </button>
        ))}
      </fieldset>
    </div>
  );
};

const MenuIcon = ({ children }: { children: ReactNode }) => (
  <span className="text-wz-fg-3 inline-flex [&_svg]:size-[15px] [&_svg]:stroke-[1.75]">
    {children}
  </span>
);

/** The signed-in person at the foot of the sidebar: theme, settings, sign out. */
export const AccountMenu = ({
  email,
  name,
  placement,
  role,
}: {
  email: string;
  name: string;
  placement: AppShellPlacement;
  role: string;
}) => {
  const [open, setOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const rail = placement === "rail";

  const handleSignOut = async () => {
    setIsPending(true);
    const result = await signOut().catch((cause: unknown) => ({
      error: { message: cause instanceof Error ? cause.message : "" },
    }));
    if (result.error) {
      toast.error("Could not sign out. Try again.");
      setIsPending(false);
      return;
    }
    // A full navigation drops every cached query of the signed-out user.
    window.location.assign("/sign-in");
  };

  if (placement === "bar") {
    return null;
  }

  if (placement === "sheet") {
    return (
      <div className="flex flex-col">
        <div className="flex h-14 items-center gap-3 px-2.5">
          <span
            aria-hidden="true"
            className="border-wz-border bg-wz-raised text-wz-fg-2 grid size-8 flex-none place-items-center rounded-[8px] border"
          >
            <User className="size-4 stroke-[1.75]" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col leading-[1.3]">
            <span className="truncate font-medium">{name}</span>
            <span className="text-wz-fg-4 truncate text-[12.5px]">{email}</span>
          </span>
        </div>
        <SheetThemeRow />
        <button
          className="text-wz-fg hover:bg-wz-active focus-visible:bg-wz-active flex h-11 w-full items-center gap-3 rounded-[10px] border-0 bg-transparent px-2.5 text-left outline-none disabled:opacity-45"
          disabled={isPending}
          onClick={handleSignOut}
          type="button"
        >
          <span className="text-wz-fg-3 grid w-8 place-items-center [&_svg]:size-[18px] [&_svg]:stroke-[1.75]">
            <Power />
          </span>
          {isPending ? "Signing out…" : "Sign out"}
        </button>
      </div>
    );
  }

  const menu = (
    <PopoverContent
      align={rail ? "end" : "start"}
      aria-label="Account"
      className={cn(SHELL_POPUP, rail ? "w-[240px]" : "w-(--anchor-width)")}
      side={rail ? "right" : "top"}
      sideOffset={rail ? 11 : 10}
    >
      <div className="flex flex-col gap-px px-2 pt-2 pb-1.5">
        <span className="truncate text-[13px] font-medium">{name}</span>
        <span className="text-wz-fg-4 truncate text-[12px]">{email}</span>
      </div>
      <Divider />
      <ThemeRow />
      <Divider />
      <Link className={ITEM} href="/settings" onClick={() => setOpen(false)}>
        <MenuIcon>
          <User />
        </MenuIcon>
        Settings
      </Link>
      <button
        className={ITEM}
        disabled={isPending}
        onClick={handleSignOut}
        type="button"
      >
        <MenuIcon>
          <Power />
        </MenuIcon>
        {isPending ? "Signing out…" : "Sign out"}
      </button>
    </PopoverContent>
  );

  if (rail) {
    return (
      <Popover onOpenChange={setOpen} open={open}>
        <PopoverTrigger
          aria-label={`${name} · account`}
          className={RAIL_BUTTON}
        >
          <UserTile />
        </PopoverTrigger>
        {menu}
      </Popover>
    );
  }

  return (
    <div className="border-wz-raised flex-none border-t pt-2">
      <Popover onOpenChange={setOpen} open={open}>
        <PopoverTrigger
          aria-label={`Account menu, ${name}`}
          className="text-wz-fg hover:bg-wz-hover data-popup-open:bg-wz-raised focus-visible:ring-wz-accent flex h-11 w-full items-center gap-2.5 rounded-[8px] border border-transparent bg-transparent px-1.5 text-left outline-none focus-visible:ring-2"
        >
          <UserTile />
          <span className="flex min-w-0 flex-1 flex-col leading-[1.25]">
            <span className="truncate text-[13px] font-medium">{name}</span>
            <span className="text-wz-fg-4 truncate text-[12px]">{role}</span>
          </span>
          <Ellipsis
            aria-hidden="true"
            className="text-wz-fg-4 size-4 flex-none stroke-2"
          />
        </PopoverTrigger>
        {menu}
      </Popover>
    </div>
  );
};
