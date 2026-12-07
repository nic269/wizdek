"use client";

import type {
  AppShellListItem,
  AppShellSection,
  AppShellTone,
} from "@repo/design-system";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import { flowState } from "../flows/flow-labels";
import { lastRunLine } from "../functions/functions-list";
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
  useFunctions,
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

/** The OMS connections the signed-in operator can open, from the Works module. */
interface OmsConnection {
  enabled: boolean;
  hasApi: boolean;
  id: string;
  name: string;
  safetyClass: "production" | "staging" | string;
}
const useOmsConnections = () => {
  const client = useQueryClient();
  useEffect(() => {
    const refresh = () =>
      client.invalidateQueries({ queryKey: ["shell", "oms-connections"] });
    window.addEventListener("oms-connections-changed", refresh);
    return () => window.removeEventListener("oms-connections-changed", refresh);
  }, [client]);
  return useQuery({
    queryFn: async ({ signal }) => {
      const response = await fetch("/works/oms-management/api/profiles", {
        cache: "no-store",
        signal,
      });
      // No access: no list, and no add button.
      if (!response.ok) {
        return null;
      }
      const data = (await response.json()) as { profiles: OmsConnection[] };
      return data.profiles.filter(({ enabled }) => enabled);
    },
    queryKey: ["shell", "oms-connections"],
    retry: false,
  });
};

type AddLink = { href: string; label: string } | undefined;

/** Where each list's add button leads, for lists the user may add to. */
const useAddLinks = (
  can: (permission: `${string}:${string}`) => boolean,
  omsAccess: boolean
) =>
  useMemo(() => {
    const when = (allowed: boolean, href: string, label: string): AddLink =>
      allowed ? { href, label } : undefined;
    return {
      connections: when(
        can("databases:manage"),
        "/database/new",
        "Add a connection"
      ),
      flows: when(can("flows:manage"), "/flows?new=1", "New flow"),
      functions: when(
        can("functions:manage"),
        "/functions?new=1",
        "New function"
      ),
      oms: when(
        omsAccess,
        "/works/oms-management?new=1",
        "Add an OMS connection"
      ),
      stores: when(
        can("stores:manage"),
        "/stores?connect=token",
        "Connect a store"
      ),
    };
  }, [can, omsAccess]);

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
  // On the functions pages, the Automation list is the functions.
  const onFunctions = path.startsWith("/functions");
  const functions = useFunctions(
    organizationId,
    onFunctions && can("functions:read")
  ).data;
  const omsConnections = useOmsConnections().data;
  const openProfile = path.startsWith("/works") ? params.get("profile") : null;
  const connections = useDatabaseConnections(
    organizationId,
    can("databases:read")
  ).data;

  const adds = useAddLinks(can, Boolean(omsConnections));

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

    const functionItems: AppShellListItem[] = (functions ?? []).map((fn) => {
      const { tone } = lastRunLine(fn.lastRun);
      const looks: Record<
        typeof tone,
        Pick<AppShellListItem, "dot" | "meta">
      > = {
        err: { dot: "red", meta: "Failed" },
        live: { dot: "accent", meta: "Running" },
        none: { dot: "neutral", meta: fn.lastRun ? "" : "Never run" },
        ok: { dot: "green", meta: "" },
      };
      return {
        ...looks[tone],
        current: path.startsWith(`/functions/${fn.id}`),
        href: `/functions/${fn.id}`,
        id: fn.id,
        name: fn.name,
        pulse: tone === "live",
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

    const omsItems: AppShellListItem[] = (omsConnections ?? []).map(
      (connection) => ({
        current: openProfile === connection.id,
        dot: connection.hasApi ? "green" : "amber",
        href: `/works/oms-management?profile=${encodeURIComponent(connection.id)}`,
        id: connection.id,
        meta: connection.safetyClass === "production" ? "Prod" : "Stg",
        name: connection.name,
      })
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
      // A fixed list of resource types, so the number says nothing.
      count: false,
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
        groups: [
          {
            add: adds.stores,
            items: storeItems,
            label: "Stores",
          },
        ],
        listTitle: "Stores",
      };
    };

    const extras: Record<string, SectionExtras> = {
      automation: {
        badges: running.length
          ? { "/flows": { label: `${running.length} running`, tone: "info" } }
          : {},
        dot: running.length ? "accent" : null,
        ...(onFunctions
          ? {
              groups: [
                {
                  add: adds.functions,
                  items: functionItems,
                  label: "Functions",
                },
              ],
              listTitle: "Functions",
            }
          : {
              groups: [
                {
                  add: adds.flows,
                  items: flowItems,
                  label: "Flows",
                },
              ],
              listTitle: "Flows",
            }),
        pulse: running.length > 0,
      },
      data: {
        groups: [
          {
            add: adds.connections,
            items: connectionItems,
            label: "Connections",
          },
        ],
        listTitle: "Connections",
      },
      works: {
        groups: [
          {
            add: adds.oms,
            items: omsItems,
            label: "OMS connections",
          },
        ],
        listTitle: "OMS connections",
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
    adds,
    connections,
    flows,
    functions,
    metafieldsStore,
    onFunctions,
    omsConnections,
    onConsole,
    openProfile,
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
