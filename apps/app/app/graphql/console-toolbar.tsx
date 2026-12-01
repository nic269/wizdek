"use client";

import type { apiClient } from "@repo/api/client";
import {
  Button,
  Check,
  ChevronDown,
  CircleCheck,
  cn,
  describeStatus,
  EnvTag,
  IdentityChip,
  ShellHeader,
} from "@repo/design-system";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@repo/design-system/components/ui/dropdown-menu";
import { Label } from "@repo/design-system/components/ui/label";
import { Switch } from "@repo/design-system/components/ui/switch";
import { OptionSelect } from "../lib/option-select";
import type { Store } from "../stores/store-labels";

export type ApiVersion = Awaited<
  ReturnType<typeof apiClient.shopifyGraphql.versions>
>["data"]["versions"][number];

const StorePicker = ({
  onStoreChange,
  store,
  stores,
}: {
  onStoreChange: (storeId: string) => void;
  store: Store | undefined;
  stores: Store[];
}) => {
  const prod = store?.environment === "PROD";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label="Store"
            className={cn(
              "h-[34px] min-w-[260px] justify-start gap-[9px] pr-2.5 pl-2 font-normal",
              prod &&
                "border-(--prod-border) bg-(--prod-bg) hover:bg-(--prod-bg)"
            )}
            variant="outline"
          />
        }
      >
        {store ? (
          <>
            <IdentityChip id={store.id} name={store.name} size={22} />
            <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
              <span className="truncate text-sm leading-none font-semibold">
                {store.name}
              </span>
              <span className="text-muted-foreground truncate text-xs leading-none tabular-nums">
                {store.shopDomain}
              </span>
            </span>
            <EnvTag compact environment={store.environment} />
          </>
        ) : (
          <span className="text-muted-foreground flex-1 text-left">
            Choose a store
          </span>
        )}
        <ChevronDown className="text-muted-foreground size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-[340px] p-1.5"
        sideOffset={6}
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-muted-foreground px-2 pt-2 pb-1.5 text-xs font-medium">
            Connected stores
          </DropdownMenuLabel>
          {stores.map((item) => {
            const connected = item.status === "CONNECTED";
            return (
              <DropdownMenuItem
                className="gap-[9px] p-2"
                disabled={!connected}
                key={item.id}
                onClick={() => onStoreChange(item.id)}
              >
                <IdentityChip id={item.id} name={item.name} size={22} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm leading-[1.25] font-medium">
                    {item.name}
                  </span>
                  <span className="text-muted-foreground block truncate text-xs leading-[1.3]">
                    {connected
                      ? `Connected · ${item.scopes.length} scopes`
                      : describeStatus(item.status).label}
                  </span>
                </span>
                <EnvTag compact environment={item.environment} />
                {item.id === store?.id ? <Check className="size-3.5" /> : null}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export function ConsoleToolbar({
  apiVersion,
  costDebug,
  onApiVersionChange,
  onCostDebugChange,
  onStoreChange,
  organizationName,
  store,
  stores,
  versions,
}: {
  apiVersion: string;
  costDebug: boolean;
  onApiVersionChange: (apiVersion: string) => void;
  onCostDebugChange: (costDebug: boolean) => void;
  onStoreChange: (storeId: string) => void;
  organizationName: string;
  store: Store | undefined;
  stores: Store[];
  versions: ApiVersion[];
}) {
  return (
    <ShellHeader
      actions={
        <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <CircleCheck className="size-3.5" />
          Saved queries sync to {organizationName}
        </span>
      }
      context={
        <>
          <StorePicker
            onStoreChange={onStoreChange}
            store={store}
            stores={stores}
          />
          <OptionSelect
            aria-label="API version"
            className="h-[30px]! w-auto text-sm tabular-nums"
            onValueChange={onApiVersionChange}
            options={versions.map((version) => ({
              label: version.displayName,
              value: version.handle,
            }))}
            value={apiVersion || null}
          />
          <Label
            className="text-foreground-2 h-[30px] gap-2 px-1 text-sm font-medium"
            htmlFor="graphql-cost-debug"
          >
            <Switch
              checked={costDebug}
              id="graphql-cost-debug"
              onCheckedChange={onCostDebugChange}
            />
            Detailed cost
          </Label>
          <span aria-hidden="true" className="bg-border h-5 w-px" />
        </>
      }
      crumbs={[
        { label: "Shopify" },
        {
          label: (
            <h1 className="text-foreground truncate text-sm font-[550]">
              GraphQL console
            </h1>
          ),
        },
      ]}
      productionNote="Production store. Mutations run against live data."
      risk={store?.environment === "PROD" ? "production" : undefined}
    />
  );
}
