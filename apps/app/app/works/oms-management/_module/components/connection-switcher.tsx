"use client";

import {
  Check,
  ChevronDown,
  cn,
  PICKER_FIELD,
  Plus,
  SHELL_POPUP,
} from "@repo/design-system";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@repo/design-system/components/ui/popover";
import { useState } from "react";
import type { PublicProfile } from "../lib/contracts";

const OPTION =
  "flex w-full items-center gap-2.5 rounded-[8px] border-0 bg-transparent px-2.5 py-2 text-left text-[13px] text-wz-fg no-underline outline-none hover:bg-wz-active focus-visible:bg-wz-active";

/** "Prod" in red or "Stg" in cyan, as the board's connection pills. */
export const EnvironmentPill = ({
  long = false,
  profile,
}: {
  long?: boolean;
  profile: PublicProfile;
}) => {
  const production = profile.safetyClass === "production";
  const tone = production ? "var(--wz-red)" : "var(--wz-cyan)";
  let label = production ? "Prod" : "Stg";
  if (long) {
    label = production ? "Production environment" : "Staging environment";
  }
  return (
    <span
      className={cn(
        "inline-flex h-5 flex-none items-center gap-[5px] rounded-full px-[7px] text-[11px] font-medium whitespace-nowrap",
        production ? "text-wz-red-3" : "text-wz-cyan-2"
      )}
      style={{ background: `color-mix(in srgb, ${tone} 10%, transparent)` }}
    >
      {long ? (
        <span
          aria-hidden="true"
          className="size-1.5 rounded-full"
          style={{ background: tone }}
        />
      ) : null}
      {label}
    </span>
  );
};

/** Green once an OMS API is saved for the connection, amber without one. */
export const apiDot = (profile: PublicProfile) =>
  profile.hasApi ? "var(--wz-green)" : "var(--wz-amber)";

/**
 * The last breadcrumb: the OMS connection, with a list to switch to another.
 * On phones it is a page field with the database and revision under the name.
 */
export function ConnectionSwitcher({
  canAdd,
  field = false,
  onAdd,
  onPick,
  profile,
  profiles,
}: {
  canAdd: boolean;
  field?: boolean;
  onAdd: () => void;
  onPick: (profile: PublicProfile) => void;
  profile: PublicProfile;
  profiles: readonly PublicProfile[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        aria-label={`Switch OMS connection, current ${profile.name}`}
        className={
          field
            ? cn(PICKER_FIELD, "h-auto min-h-12 py-1.5")
            : "text-wz-fg hover:bg-wz-active focus-visible:ring-wz-accent -ml-1.5 inline-flex h-7 items-center gap-1.5 rounded-[7px] border-0 bg-transparent pr-1.5 pl-2 text-[13px] font-medium outline-none focus-visible:ring-2"
        }
      >
        <span
          aria-hidden="true"
          className={cn(
            "flex-none rounded-full",
            field ? "size-2" : "size-[7px]"
          )}
          style={{ background: apiDot(profile) }}
        />
        {field ? (
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="flex min-w-0 items-center gap-2 font-medium">
              <span className="truncate">{profile.name}</span>
              <EnvironmentPill profile={profile} />
            </span>
            <span className="text-wz-fg-4 truncate text-[12px]">
              {profile.databaseLabel} · revision {profile.revision}
            </span>
          </span>
        ) : (
          <span className="max-w-[240px] truncate">{profile.name}</span>
        )}
        <ChevronDown aria-hidden="true" className="text-wz-fg-4 size-3.5" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className={cn(SHELL_POPUP, "max-h-[420px] w-[280px] overflow-auto p-1")}
        sideOffset={6}
      >
        <div
          aria-label="OMS connection"
          className="flex flex-col"
          role="listbox"
        >
          {profiles.map((item) => (
            <button
              aria-selected={item.id === profile.id}
              className={OPTION}
              key={item.id}
              onClick={() => {
                setOpen(false);
                onPick(item);
              }}
              role="option"
              type="button"
            >
              <span className="flex w-3.5 flex-none">
                {item.id === profile.id ? (
                  <Check
                    aria-hidden="true"
                    className="size-3.5 stroke-[2.25]"
                  />
                ) : null}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{item.name}</span>
                <span className="text-wz-fg-4 truncate font-mono text-[11.5px]">
                  {item.databaseLabel}
                </span>
              </span>
              <EnvironmentPill profile={item} />
            </button>
          ))}
        </div>
        {canAdd ? (
          <div className="border-wz-border -mx-1 mt-1 border-t px-1 pt-1">
            <button
              className={OPTION}
              onClick={() => {
                setOpen(false);
                onAdd();
              }}
              type="button"
            >
              <Plus aria-hidden="true" className="text-wz-fg-3 size-3.5" />
              Add connection
            </button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
