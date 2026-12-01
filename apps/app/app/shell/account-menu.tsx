"use client";

import { signOut } from "@repo/auth/client";
import {
  Button,
  Ellipsis,
  initialsOf,
  LogOut,
  notifyAction,
  Settings,
} from "@repo/design-system";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@repo/design-system/components/ui/dropdown-menu";
import Link from "next/link";
import { useState } from "react";

/** The signed-in person at the foot of the sidebar, with settings and sign out. */
export const AccountMenu = ({
  email,
  name,
}: {
  email: string;
  name: string;
}) => {
  const [isPending, setIsPending] = useState(false);

  const handleSignOut = async () => {
    setIsPending(true);
    try {
      await notifyAction(
        signOut().then((result) => {
          if (result.error) {
            throw new Error(result.error.message);
          }
        }),
        {
          error: "Could not sign out. Try again.",
          loading: "Signing out…",
          success: "Signed out",
        }
      );
      // A full navigation drops every cached query of the signed-out user.
      window.location.assign("/sign-in");
    } catch {
      setIsPending(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label={`Open account menu for ${name}`}
            className="text-sidebar-foreground hover:bg-sidebar-hover aria-expanded:bg-sidebar-hover h-auto w-full justify-start gap-2.5 rounded-lg px-2 py-1.5 text-left font-normal in-data-[collapsed=true]:justify-center in-data-[collapsed=true]:p-1.5"
            variant="ghost"
          />
        }
      >
        <span
          aria-hidden="true"
          className="grid size-6 shrink-0 place-items-center rounded-full bg-[#dfe7f6] text-xs font-semibold text-(--status-info-fg)"
        >
          {initialsOf(name)}
        </span>
        <span className="text-foreground-2 min-w-0 flex-1 truncate text-sm in-data-[collapsed=true]:hidden">
          {name}
        </span>
        <Ellipsis className="text-faint size-3.5 in-data-[collapsed=true]:hidden" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-[230px] p-1.5"
        side="top"
        sideOffset={6}
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-muted-foreground truncate p-2 text-xs font-normal">
            {email}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuItem
          className="gap-[9px] px-2 py-[7px] text-sm font-medium"
          render={<Link href="/settings" />}
        >
          <Settings className="size-[15px]" />
          Settings
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="gap-[9px] px-2 py-[7px] text-sm font-medium"
          disabled={isPending}
          onClick={handleSignOut}
        >
          <LogOut className="size-[15px]" />
          {isPending ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
