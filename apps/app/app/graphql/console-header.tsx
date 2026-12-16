"use client";

import type { apiClient } from "@repo/api/client";
import {
  BookOpen,
  Button,
  cn,
  Ellipsis,
  History,
  ListTree,
  PageTitle,
  ShellHeader,
  usePhone,
} from "@repo/design-system";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@repo/design-system/components/ui/dropdown-menu";
import { OptionSelect } from "../lib/option-select";
import type { Store } from "../lib/queries";
import { StorePicker } from "../lib/store-picker";
import { PANEL_TITLES, type PanelId } from "./console-panel";

export type ApiVersion = Awaited<
  ReturnType<typeof apiClient.shopifyGraphql.versions>
>["data"]["versions"][number];

const CRUMBS = [{ label: "Shopify" }, { label: "GraphQL console" }];
const MENU_ITEM = "h-10 gap-2.5 rounded-[8px] px-2.5 text-[14px]";
const PANEL_ICONS = { docs: BookOpen, explorer: ListTree, history: History };

const VersionSelect = ({
  apiVersion,
  field = false,
  onChange,
  versions,
}: {
  apiVersion: string;
  field?: boolean;
  onChange: (version: string) => void;
  versions: readonly ApiVersion[];
}) => (
  <span className="relative inline-flex items-center">
    <span
      aria-hidden="true"
      className="text-wz-fg-4 pointer-events-none absolute left-2.5 z-1 text-[12px]"
    >
      API
    </span>
    <OptionSelect
      aria-label="API version"
      className={cn(
        "w-auto pl-9 font-mono text-[12px]",
        field ? "h-11 rounded-[10px]" : "h-8"
      )}
      onValueChange={onChange}
      options={versions.map((version) => ({
        label: version.handle,
        value: version.handle,
      }))}
      value={apiVersion}
    />
  </span>
);

/** Docs, explorer and history behind one button (phones). */
const PanelMenu = ({ onPanel }: { onPanel: (panel: PanelId) => void }) => (
  <DropdownMenu>
    <DropdownMenuTrigger
      render={
        <Button
          aria-label="Docs, explorer and history"
          size="icon"
          variant="ghost"
        />
      }
    >
      <Ellipsis aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuContent
      align="end"
      className="bg-wz-raised border-wz-border w-[220px] rounded-[12px] border p-1.5 shadow-[0_16px_40px_color-mix(in_srgb,var(--wz-shadow)_50%,transparent)]"
    >
      {(["docs", "explorer", "history"] as const).map((panel) => {
        const Icon = PANEL_ICONS[panel];
        return (
          <DropdownMenuItem
            className={MENU_ITEM}
            key={panel}
            onClick={() => onPanel(panel)}
          >
            <Icon aria-hidden="true" />
            {PANEL_TITLES[panel]}
          </DropdownMenuItem>
        );
      })}
    </DropdownMenuContent>
  </DropdownMenu>
);

/**
 * Shopify / GraphQL console, then the store and API version a run targets.
 * Phones show the title with a menu for the side panels, and the pickers as
 * fields under it.
 */
export function ConsoleHeader({
  apiVersion,
  onApiVersionChange,
  onPanel,
  onStoreChange,
  store,
  stores,
  versions,
}: {
  apiVersion: string;
  onApiVersionChange: (version: string) => void;
  onPanel: (panel: PanelId) => void;
  onStoreChange: (store: Store) => void;
  store: Store;
  stores: readonly Store[];
  versions: readonly ApiVersion[];
}) {
  // Mounted only on phones, so each picker exists once for assistive tech.
  const phone = usePhone();
  return (
    <>
      <ShellHeader
        context={
          <span
            className="flex items-center gap-2 max-sm:hidden"
            data-wide-only
          >
            <span className="text-wz-fg-4 text-[12px] max-xl:hidden">
              Running against
            </span>
            <StorePicker onPick={onStoreChange} store={store} stores={stores} />
            <VersionSelect
              apiVersion={apiVersion}
              onChange={onApiVersionChange}
              versions={versions}
            />
          </span>
        }
        crumbs={CRUMBS}
      />
      {phone ? (
        <div className="flex flex-none flex-col gap-2.5 px-4 pt-2.5">
          <PageTitle
            actions={<PanelMenu onPanel={onPanel} />}
            title="GraphQL console"
          />
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <StorePicker
              field
              onPick={onStoreChange}
              store={store}
              stores={stores}
            />
            <VersionSelect
              apiVersion={apiVersion}
              field
              onChange={onApiVersionChange}
              versions={versions}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
