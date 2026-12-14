"use client";

import {
  ChevronDown,
  cn,
  EnvPill,
  PICKER_FIELD,
  PickerFieldValue,
  SHELL_POPUP,
} from "@repo/design-system";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@repo/design-system/components/ui/popover";
import { useState } from "react";
import { PICKER_OPTION, PickerTick } from "../lib/store-picker";
import { type DatabaseConnection, reachOf } from "./database-labels";

const Dot = ({ color, size = 7 }: { color: string; size?: number }) => (
  <span
    aria-hidden="true"
    className="flex-none rounded-full"
    style={{ background: color, height: size, width: size }}
  />
);

/** The last breadcrumb: the connection, with a list to switch to another. */
export function ConnectionSwitcher({
  connection,
  connections,
  field = false,
  onPick,
}: {
  connection: DatabaseConnection;
  /** As a page field (phones) in place of the last breadcrumb. */
  field?: boolean;
  connections: readonly DatabaseConnection[];
  onPick: (connection: DatabaseConnection) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        aria-label={`Switch connection, current ${connection.name}`}
        className={
          field
            ? PICKER_FIELD
            : "text-wz-fg hover:bg-wz-active focus-visible:ring-wz-accent -ml-1.5 inline-flex h-7 items-center gap-1.5 rounded-[7px] border-0 bg-transparent pr-1.5 pl-2 text-[13px] font-medium outline-none focus-visible:ring-2"
        }
      >
        {field ? (
          <PickerFieldValue label="Connection">
            <Dot color={reachOf(connection).dot} />
            <span className="truncate">{connection.name}</span>
            <EnvPill environment={connection.environment} short />
          </PickerFieldValue>
        ) : (
          <>
            <Dot color={reachOf(connection).dot} />
            <span className="max-w-[240px] truncate">{connection.name}</span>
          </>
        )}
        <ChevronDown aria-hidden="true" className="text-wz-fg-4 size-3.5" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className={cn(SHELL_POPUP, "max-h-[420px] w-[300px] overflow-auto p-1")}
        sideOffset={6}
      >
        <div className="text-wz-fg-4 px-2.5 pt-1.5 pb-1 text-[12px]">
          Connections
        </div>
        <div aria-label="Connection" className="flex flex-col" role="listbox">
          {connections.map((item) => {
            const reach = reachOf(item);
            return (
              <button
                aria-selected={item.id === connection.id}
                className={PICKER_OPTION}
                key={item.id}
                onClick={() => {
                  setOpen(false);
                  onPick(item);
                }}
                role="option"
                type="button"
              >
                <PickerTick on={item.id === connection.id} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{item.name}</span>
                  <span className="text-wz-fg-4 inline-flex items-center gap-1.5 text-[12px]">
                    <Dot color={reach.dot} size={6} />
                    {reach.label}
                  </span>
                </span>
                <EnvPill environment={item.environment} short />
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
