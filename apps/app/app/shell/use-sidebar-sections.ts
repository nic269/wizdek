"use client";

import type {
  AppShellListItem,
  AppShellSection,
  AppShellTone,
} from "@repo/design-system";
import { usePathname, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { useActiveOrganization } from "../lib/active-organization";
import { usePermissions } from "../lib/permissions";
import {
  isRunActive,
  useDatabaseConnections,
  useFlows,
  useOrganizationRuns,
  useStores,
} from "../lib/queries";
import { environmentShort, type SectionExtras, shellSections } from "./nav";

type Store = NonNullable<ReturnType<typeof useStores>["data"]>[number];
type Run = NonNullable<ReturnType<typeof useOrganizationRuns>["data"]>[number];

const STORE_DOTS: Record<Store["status"], AppShellTone> = {
  CONNECTED: "green",
  DISCONNECTED: "red",
  PENDING: "neutral",
  RECONNECT_REQUIRED: "amber",
};

const FAILED = new Set(["FAILED", "PARTIALLY_FAILED"]);

/** The newest run of each flow; runs arrive newest first. */
const latestRuns = (runs: readonly Run[]) => {
  const latest = new Map<string, Run>();
  for (const run of runs) {
    if (!latest.has(run.flowId)) {
      latest.set(run.flowId, run);
    }
  }
  return latest;
};

/**
 * The sidebar sections with their live parts: badges and dots for stores to
 * reconnect and runs in progress, and each section's list (needs attention,
 * stores, flows, database connections).
 */
export const useSidebarSections = (): AppShellSection[] => {
  const { organization } = useActiveOrganization();
  const { can } = usePermissions();
  const organizationId = organization?.id ?? null;
  const path = usePathname();
  const openStore = useSearchParams().get("store");
  const stores = useStores(organizationId, can("stores:read")).data;
  const runs = useOrganizationRuns(organizationId, can("flows:read")).data;
  const flows = useFlows(organizationId, can("flows:read")).data;
  const connections = useDatabaseConnections(
    organizationId,
    can("databases:read")
  ).data;

  return useMemo(() => {
    const latest = latestRuns(runs ?? []);
    const toReconnect = (stores ?? []).filter(
      ({ status }) => status === "RECONNECT_REQUIRED"
    );
    const running = (runs ?? []).filter(({ status }) => isRunActive(status));
    const failedFlows = [...latest.values()].filter(({ status }) =>
      FAILED.has(status)
    );

    const attention: AppShellListItem[] = [
      ...toReconnect.map((store) => ({
        dot: "amber" as const,
        href: `/stores?store=${store.id}`,
        id: `store-${store.id}`,
        meta: "Reconnect",
        name: store.name,
      })),
      ...failedFlows.map((run) => ({
        dot: "red" as const,
        href: `/flows/${run.flowId}/runs/${run.id}`,
        id: `run-${run.id}`,
        meta: "Run failed",
        name: run.flowName,
      })),
    ];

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
        let dot: AppShellTone = flow.status === "DRAFT" ? "neutral" : "green";
        let meta = flow.status === "DRAFT" ? "Draft" : "Active";
        if (run && isRunActive(run.status)) {
          dot = "accent";
          meta = "Running";
        } else if (run && FAILED.has(run.status)) {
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
        groups: [{ items: storeItems, label: "Stores" }],
        listTitle: "Stores",
      },
    };
    return shellSections(extras);
  }, [connections, flows, openStore, path, runs, stores]);
};
