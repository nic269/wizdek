"use client";

import {
  Check,
  ChevronDown,
  cn,
  EnvPill,
  SHELL_POPUP,
} from "@repo/design-system";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@repo/design-system/components/ui/popover";
import { useState } from "react";
import type { Store } from "../../lib/queries";
import { RESOURCES, type Resource, type ResourceCounts } from "./resources";

const OPTION =
  "flex w-full items-center gap-2.5 rounded-[8px] border-0 bg-transparent px-2.5 py-[7px] text-left text-[13px] text-wz-fg outline-none hover:bg-wz-active focus-visible:bg-wz-active aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-transparent";

const Tick = ({ on }: { on: boolean }) => (
  <span className="flex w-3.5 flex-none">
    {on ? (
      <Check aria-hidden="true" className="size-3.5 stroke-[2.25]" />
    ) : null}
  </span>
);

/** The last breadcrumb: the resource, with a list to switch it. */
export function ResourcePicker({
  counts,
  onPick,
  resource,
}: {
  counts: ResourceCounts | undefined;
  onPick: (resource: Resource) => void;
  resource: Resource;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        aria-label={`Switch resource, current ${resource.label}`}
        className="text-wz-fg hover:bg-wz-active focus-visible:ring-wz-accent -ml-1.5 inline-flex h-7 items-center gap-1.5 rounded-[7px] border-0 bg-transparent pr-1.5 pl-2 text-[13px] font-medium outline-none focus-visible:ring-2"
      >
        {resource.label}
        <ChevronDown aria-hidden="true" className="text-wz-fg-4 size-3.5" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className={cn(SHELL_POPUP, "max-h-[420px] w-60 overflow-auto p-1")}
        sideOffset={6}
      >
        <div aria-label="Resource" className="flex flex-col" role="listbox">
          {RESOURCES.map((item) => (
            <button
              aria-selected={item.slug === resource.slug}
              className={OPTION}
              key={item.slug}
              onClick={() => {
                setOpen(false);
                onPick(item);
              }}
              role="option"
              type="button"
            >
              <Tick on={item.slug === resource.slug} />
              <span className="flex-1">{item.label}</span>
              <span className="text-wz-fg-4 text-[12px] tabular-nums">
                {counts?.[item.slug] ?? ""}
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const STATUS_NOTES: Record<Store["status"], string> = {
  CONNECTED: "Connected",
  DISCONNECTED: "Disconnected",
  PENDING: "Connecting",
  RECONNECT_REQUIRED: "Needs a reconnect",
};

/** "Store [name · env]" at the right of the header, with a list to switch. */
export function StorePicker({
  onPick,
  store,
  stores,
}: {
  onPick: (store: Store) => void;
  store: Store;
  stores: readonly Store[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <span className="flex items-center gap-2">
      <span className="text-wz-fg-4 text-[12px]">Store</span>
      <Popover onOpenChange={setOpen} open={open}>
        <PopoverTrigger
          aria-label={`Switch store, current ${store.name}`}
          className="border-wz-border bg-wz-panel text-wz-fg hover:bg-wz-active focus-visible:ring-wz-accent inline-flex h-8 items-center gap-2 rounded-[8px] border pr-2 pl-2.5 text-[13px] outline-none focus-visible:ring-2"
        >
          <span className="max-w-[200px] truncate font-medium">
            {store.name}
          </span>
          <EnvPill environment={store.environment} short />
          <ChevronDown aria-hidden="true" className="text-wz-fg-4 size-3.5" />
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className={cn(SHELL_POPUP, "w-[260px] p-1")}
          sideOffset={8}
        >
          <div aria-label="Store" className="flex flex-col" role="listbox">
            {stores.map((item) => {
              const usable = item.status === "CONNECTED";
              return (
                <button
                  aria-disabled={!usable}
                  aria-selected={item.id === store.id}
                  className={cn(OPTION, "py-2")}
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
                  <Tick on={item.id === store.id} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{item.name}</span>
                    <span className="text-wz-fg-4 text-[12px]">
                      {STATUS_NOTES[item.status]}
                    </span>
                  </span>
                  <EnvPill environment={item.environment} short />
                </button>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>
    </span>
  );
}
