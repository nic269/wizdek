"use client";

import type { apiClient } from "@repo/api/client";
import { ShellHeader } from "@repo/design-system";
import { OptionSelect } from "../lib/option-select";
import type { Store } from "../lib/queries";
import { StorePicker } from "../lib/store-picker";

export type ApiVersion = Awaited<
  ReturnType<typeof apiClient.shopifyGraphql.versions>
>["data"]["versions"][number];

const CRUMBS = [{ label: "Shopify" }, { label: "GraphQL console" }];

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
          <span className="relative inline-flex items-center">
            <span
              aria-hidden="true"
              className="text-wz-fg-4 pointer-events-none absolute left-2.5 z-1 text-[12px]"
            >
              API
            </span>
            <OptionSelect
              aria-label="API version"
              className="h-8 w-auto pl-9 font-mono text-[12px]"
              onValueChange={onApiVersionChange}
              options={versions.map((version) => ({
                label: version.handle,
                value: version.handle,
              }))}
              value={apiVersion}
            />
          </span>
        </span>
      }
      crumbs={CRUMBS}
    />
  );
}
