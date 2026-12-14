"use client";

import {
  Check,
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
import type { Store } from "./queries";

/** One row of a header popover list: a tick, its text, then extras. */
export const PICKER_OPTION =
  "flex w-full items-center gap-2.5 rounded-[8px] border-0 bg-transparent px-2.5 py-2 text-left text-[13px] text-wz-fg outline-none hover:bg-wz-active focus-visible:bg-wz-active aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-transparent";

/** The tick in front of the chosen row of a header popover list. */
export const PickerTick = ({ on }: { on: boolean }) => (
  <span className="flex w-3.5 flex-none">
    {on ? (
      <Check aria-hidden="true" className="size-3.5 stroke-[2.25]" />
    ) : null}
  </span>
);

const STATUS_NOTES: Record<Store["status"], string> = {
  CONNECTED: "",
  DISCONNECTED: "Disconnected",
  PENDING: "Connecting",
  RECONNECT_REQUIRED: "Needs a reconnect",
};

/**
 * The store a page works on, as a header button with its environment, and
 * a list of the organization's stores to switch to. Only connected stores
 * can be picked.
 */
export function StorePicker({
  field = false,
  onPick,
  store,
  stores,
}: {
  /** As a page field (phones) in place of a header button. */
  field?: boolean;
  onPick: (store: Store) => void;
  store: Store;
  stores: readonly Store[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        aria-label={`Store, ${store.name}`}
        className={
          field
            ? PICKER_FIELD
            : "border-wz-border bg-wz-panel text-wz-fg hover:bg-wz-active focus-visible:ring-wz-accent inline-flex h-8 items-center gap-2 rounded-[8px] border pr-2 pl-2.5 text-[13px] outline-none focus-visible:ring-2"
        }
      >
        {field ? (
          <PickerFieldValue label="Store">
            <span className="truncate">{store.name}</span>
            <EnvPill environment={store.environment} short />
          </PickerFieldValue>
        ) : (
          <>
            <span className="max-w-[200px] truncate font-medium">
              {store.name}
            </span>
            <EnvPill environment={store.environment} short />
          </>
        )}
        <ChevronDown aria-hidden="true" className="text-wz-fg-4 size-3.5" />
      </PopoverTrigger>
      <PopoverContent
        align={field ? "start" : "end"}
        className={cn(SHELL_POPUP, "w-[290px] p-1")}
        sideOffset={8}
      >
        <div aria-label="Store" className="flex flex-col" role="listbox">
          <div className="text-wz-fg-4 px-2.5 pt-1.5 pb-1 text-[12px]">
            Stores
          </div>
          {stores.map((item) => {
            const usable = item.status === "CONNECTED";
            return (
              <button
                aria-disabled={!usable}
                aria-selected={item.id === store.id}
                className={PICKER_OPTION}
                key={item.id}
                onClick={() => {
                  if (!usable) {
                    return;
                  }
                  setOpen(false);
                  onPick(item);
                }}
                role="option"
                type="button"
              >
                <PickerTick on={item.id === store.id} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{item.name}</span>
                  <span className="text-wz-fg-4 truncate text-[12px]">
                    {STATUS_NOTES[item.status] || item.shopDomain}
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
