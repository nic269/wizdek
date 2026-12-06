"use client";

import type {
  AppShellListItem,
  AppShellSection,
  AppShellTone,
} from "@repo/design-system";
import { usePathname, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { flowState } from "../flows/flow-labels";
import { useSavedQueryGroups } from "../graphql/saved-queries-sidebar";
import { useActiveOrganization } from "../lib/active-organization";
import {
  attentionItems,
  attentionLink,
  isRunFailed,
  latestRunPerFlow,
} from "../lib/attention";
import { usePermissions } from "../lib/permissions";
import {
  isRunActive,
  useDatabaseConnections,
  useFlows,
  useOrganizationRuns,
  useStores,
} from "../lib/queries";
import {
  metafieldsHref,
  RESOURCE_GROUPS,
  resourceBySlug,
  useResourceCounts,
} from "../shopify/metafields/resources";
import { environmentShort, type SectionExtras, shellSections } from "./nav";

type Store = NonNullable<ReturnType<typeof useStores>["data"]>[number];
const STORE_DOTS: Record<Store["status"], AppShellTone> = {
  CONNECTED: "green",
  DISCONNECTED: "red",
  PENDING: "neutral",
  RECONNECT_REQUIRED: "amber",
};

/**
 * The sidebar sections with their live parts: badges and dots for stores to
 * reconnect and runs in progress, and each section's list (needs attention,
 * stores, flows, database connections).
 */
export const useSidebarSections = (userId: string): AppShellSection[] => {
  const { organization } = useActiveOrganization();
  const { can } = usePermissions();
  const organizationId = organization?.id ?? null;
  const path = usePathname();
  const params = useSearchParams();
  const openStore = params.get("store");
  const openResource = params.get("resource");
  const onMetafields = path === "/shopify/metafields";
  const metafieldsStore =
    onMetafields && can("graphql:query") ? openStore : null;
  const resourceCounts = useResourceCounts(metafieldsStore).data;
  // On the console, the Shopify list is the organization's saved queries.
  const onConsole = path === "/graphql" && can("graphql:query");
  const savedQueryGroups = useSavedQueryGroups({
    canManage: can("stores:manage"),
    enabled: onConsole,
    organizationId,
    organizationName: organization?.name ?? "",
    userId,
  });
  const stores = useStores(organizationId, can("stores:read")).data;
  const runs = useOrganizationRuns(organizationId, can("flows:read")).data;
  const flows = useFlows(organizationId, can("flows:read")).data;
  const connections = useDatabaseConnections(
    organizationId,
    can("databases:read")
  ).data;

  return useMemo(() => {
    const latest = latestRunPerFlow(runs ?? []);
    const toReconnect = (stores ?? []).filter(
      ({ status }) => status === "RECONNECT_REQUIRED"
    );
    const running = (runs ?? []).filter(({ status }) => isRunActive(status));

    const attention: AppShellListItem[] = attentionItems({
      connections,
      runs,
      stores,
    }).map((item) => ({
      ...attentionLink(item),
      dot: item.kind === "store" ? "amber" : "red",
      id: item.id,
    }));

    const storeItems: AppShellListItem[] = (stores ?? []).map((store) => ({
      current: path === "/stores" && openStore === store.id,
      dot: STORE_DOTS[store.status],
      href: `/stores?store=${store.id}`,
      id: store.id,
      meta: environmentShort(store.environment),
      name: store.name,
    }));

    const flowItems: AppShellListItem[] = (flows ?? [])
      .filter(({ status }) => status !== "ARCHIVED")
      .map((flow) => {
        const run = latest.get(flow.id);
        const draft = flowState(flow) === "DRAFT";
        let dot: AppShellTone = draft ? "neutral" : "green";
        let meta = draft ? "Draft" : "Active";
        if (run && isRunActive(run.status)) {
          dot = "accent";
          meta = "Running";
        } else if (run && isRunFailed(run.status)) {
          dot = "red";
          meta = "Failed";
        }
        return {
          current: path.startsWith(`/flows/${flow.id}`),
          dot,
          href: `/flows/${flow.id}`,
          id: flow.id,
          meta,
          name: flow.name,
          pulse: dot === "accent",
        };
      });

    const connectionItems: AppShellListItem[] = (connections ?? []).map(
      (connection) => {
        let dot: AppShellTone = "neutral";
        if (connection.lastCheckError) {
          dot = "red";
        } else if (connection.lastCheckedAt) {
          dot = "green";
        }
        return {
          current: path.startsWith(`/database/${connection.id}`),
          dot,
          href: `/database/${connection.id}`,
          id: connection.id,
          meta: environmentShort(connection.environment),
          name: connection.name,
        };
      }
    );

    // On the metafields page of a store, the Shopify list is its resources.
    const current = resourceBySlug(openResource).slug;
    const resourceGroups = RESOURCE_GROUPS.map((group) => ({
      items: group.items.map(
        (item): AppShellListItem => ({
          current: item.slug === current,
          href: metafieldsHref(metafieldsStore, item.slug),
          id: item.slug,
          meta: resourceCounts?.[item.slug] ?? "",
          name: item.label,
        })
      ),
      label: group.label,
    }));

    const shopifyList = (): Pick<
      SectionExtras,
      "emptyNote" | "groups" | "listTitle"
    > => {
      if (onConsole) {
        return {
          // Only once the list has loaded, so it doesn't flash while loading.
          emptyNote: savedQueryGroups.length
            ? `Save a query to share it with ${organization?.name ?? "your organization"}.`
            : undefined,
          groups: savedQueryGroups,
          listTitle: "Saved queries",
        };
      }
      if (metafieldsStore) {
        return { groups: resourceGroups, listTitle: "Resources" };
      }
      return {
        groups: [{ items: storeItems, label: "Stores" }],
        listTitle: "Stores",
      };
    };

    const extras: Record<string, SectionExtras> = {
      automation: {
        badges: running.length
          ? { "/flows": { label: `${running.length} running`, tone: "info" } }
          : {},
        dot: running.length ? "accent" : null,
        groups: [{ items: flowItems, label: "Flows" }],
        listTitle: "Flows",
        pulse: running.length > 0,
      },
      data: {
        groups: [{ items: connectionItems, label: "Connections" }],
        listTitle: "Connections",
      },
      home: {
        groups: [{ items: attention, label: "Needs attention" }],
        listTitle: "Needs attention",
      },
      shopify: {
        badges: toReconnect.length
          ? {
              "/stores": {
                label: String(toReconnect.length),
                tone: "warning",
              },
            }
          : {},
        dot: toReconnect.length ? "amber" : null,
        ...shopifyList(),
      },
    };
    return shellSections(extras);
  }, [
    connections,
    flows,
    metafieldsStore,
    onConsole,
    openResource,
    organization?.name,
    openStore,
    path,
    resourceCounts,
    runs,
    savedQueryGroups,
    stores,
  ]);
};
