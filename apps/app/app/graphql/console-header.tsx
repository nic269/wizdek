"use client";

import type { apiClient } from "@repo/api/client";
import {
  Check,
  ChevronDown,
  cn,
  EnvPill,
  SHELL_POPUP,
  ShellHeader,
} from "@repo/design-system";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@repo/design-system/components/ui/popover";
import { useState } from "react";
import type { Store } from "../lib/queries";

export type ApiVersion = Awaited<
  ReturnType<typeof apiClient.shopifyGraphql.versions>
>["data"]["versions"][number];

const CRUMBS = [{ label: "Shopify" }, { label: "GraphQL console" }];

const STATUS_NOTES: Record<Store["status"], string> = {
  CONNECTED: "",
  DISCONNECTED: "Disconnected",
  PENDING: "Connecting",
  RECONNECT_REQUIRED: "Reconnect required",
};

const OPTION =
  "flex w-full items-center gap-2.5 rounded-[8px] border-0 bg-transparent px-2.5 py-2 text-left text-[13px] text-wz-fg outline-none hover:bg-wz-active focus-visible:bg-wz-active aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-transparent";

function StorePicker({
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
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        aria-label={`Store, ${store.name}`}
        className="border-wz-border bg-wz-panel text-wz-fg hover:bg-wz-active focus-visible:ring-wz-accent inline-flex h-8 items-center gap-2 rounded-[8px] border pr-2 pl-2.5 text-[13px] outline-none focus-visible:ring-2"
      >
        <span className="max-w-[200px] truncate font-medium">{store.name}</span>
        <EnvPill environment={store.environment} short />
        <ChevronDown aria-hidden="true" className="text-wz-fg-4 size-3.5" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className={cn(SHELL_POPUP, "w-[290px] p-1")}
        sideOffset={8}
      >
        <div aria-label="Store" className="flex flex-col" role="listbox">
          <div className="text-wz-fg-4 px-2.5 pt-1.5 pb-1 text-[12px]">
            Connected stores
          </div>
          {stores.map((item) => {
            const usable = item.status === "CONNECTED";
            return (
              <button
                aria-disabled={!usable}
                aria-selected={item.id === store.id}
                className={OPTION}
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
                <span className="flex w-3.5 flex-none">
                  {item.id === store.id ? (
                    <Check
                      aria-hidden="true"
                      className="size-3.5 stroke-[2.25]"
                    />
                  ) : null}
                </span>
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

/** Shopify / GraphQL console, then the store and API version a run targets. */
export function ConsoleHeader({
  apiVersion,
  onApiVersionChange,
  onStoreChange,
  store,
  stores,
  versions,
}: {
  apiVersion: string;
  onApiVersionChange: (version: string) => void;
  onStoreChange: (store: Store) => void;
  store: Store;
  stores: readonly Store[];
  versions: readonly ApiVersion[];
}) {
  return (
    <ShellHeader
      context={
        <span className="flex items-center gap-2">
          <span className="text-wz-fg-4 text-[12px]">Running against</span>
          <StorePicker onPick={onStoreChange} store={store} stores={stores} />
          <label className="relative inline-flex items-center">
            <span className="text-wz-fg-4 pointer-events-none absolute left-2.5 text-[12px]">
              API
            </span>
            <select
              aria-label="API version"
              className="border-wz-border bg-wz-panel text-wz-fg hover:bg-wz-active focus-visible:ring-wz-accent h-8 appearance-none rounded-[8px] border pr-7 pl-9 font-mono text-[12px] outline-none focus-visible:ring-2"
              onChange={(event) => onApiVersionChange(event.target.value)}
              value={apiVersion}
            >
              {versions.map((version) => (
                <option key={version.handle} value={version.handle}>
                  {version.handle}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="text-wz-fg-4 pointer-events-none absolute right-2 size-3.5"
            />
          </label>
        </span>
      }
      crumbs={CRUMBS}
    />
  );
}
