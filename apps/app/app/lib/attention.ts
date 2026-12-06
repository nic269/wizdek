import type { DatabaseConnection, OrganizationRun, Store } from "./queries";

const FAILED_RUN = new Set(["FAILED", "PARTIALLY_FAILED"]);

/** The newest run of each flow; runs arrive newest first. */
export const latestRunPerFlow = (runs: readonly OrganizationRun[]) => {
  const latest = new Map<string, OrganizationRun>();
  for (const run of runs) {
    if (!latest.has(run.flowId)) {
      latest.set(run.flowId, run);
    }
  }
  return latest;
};

export const isRunFailed = (status: string) => FAILED_RUN.has(status);

export type AttentionItem =
  | { id: string; kind: "store"; store: Store }
  | { id: string; kind: "run"; run: OrganizationRun }
  | { connection: DatabaseConnection; id: string; kind: "connection" };

/**
 * What needs someone: stores to reconnect, flows whose latest run failed and
 * database connections whose last check failed. The dashboard and the Home
 * list of the sidebar show the same items.
 */
export const attentionItems = ({
  connections,
  runs,
  stores,
}: {
  connections: readonly DatabaseConnection[] | undefined;
  runs: readonly OrganizationRun[] | undefined;
  stores: readonly Store[] | undefined;
}): AttentionItem[] => [
  ...(stores ?? [])
    .filter(({ status }) => status === "RECONNECT_REQUIRED")
    .map((store) => ({
      id: `store-${store.id}`,
      kind: "store" as const,
      store,
    })),
  ...[...latestRunPerFlow(runs ?? []).values()]
    .filter(({ status }) => isRunFailed(status))
    .map((run) => ({ id: `run-${run.id}`, kind: "run" as const, run })),
  ...(connections ?? [])
    .filter(({ lastCheckError }) => Boolean(lastCheckError))
    .map((connection) => ({
      connection,
      id: `connection-${connection.id}`,
      kind: "connection" as const,
    })),
];

/** Where an item opens, its name and its short state for the sidebar. */
export const attentionLink = (item: AttentionItem) => {
  switch (item.kind) {
    case "store":
      return {
        href: `/stores?store=${item.store.id}`,
        meta: "Reconnect",
        name: item.store.name,
      };
    case "run":
      return {
        href: `/flows/${item.run.flowId}/runs/${item.run.id}`,
        meta: "Run failed",
        name: item.run.flowName,
      };
    default:
      return {
        href: `/database/${item.connection.id}`,
        meta: "Unreachable",
        name: item.connection.name,
      };
  }
};
