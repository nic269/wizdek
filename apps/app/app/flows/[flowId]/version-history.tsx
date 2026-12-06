"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import { Button, cn, toast } from "@repo/design-system";
import {
  type FlowDefinition,
  flowDefinitionSchema,
} from "@repo/flows/definition";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { formatRelative } from "../../lib/format";
import { SidePanel } from "./side-panel";

/** Store names by the version each one runs, from the flow's activations. */
export type ActiveStores = ReadonlyMap<string, string[]>;

/**
 * Each save is a version. An older one can be put back on the canvas; saving
 * then makes it the newest version.
 */
export function VersionHistory({
  activeStores,
  canManage,
  flowId,
  isDirty,
  onClose,
  onRestore,
  restoredNote,
  version,
}: {
  activeStores: ActiveStores;
  canManage: boolean;
  flowId: string;
  isDirty: boolean;
  onClose: () => void;
  onRestore: (definition: FlowDefinition, version: number) => void;
  restoredNote: string | null;
  version: number;
}) {
  const versions = useQuery({
    queryFn: async () => (await apiClient.flows.versions({ flowId })).data,
    queryKey: ["flow-versions", flowId, version],
  });
  const [restoring, setRestoring] = useState<number | null>(null);

  const restore = async (target: number) => {
    setRestoring(target);
    try {
      const { data } = await apiClient.flows.version({
        flowId,
        version: target,
      });
      onRestore(flowDefinitionSchema.parse(data.definition), target);
    } catch (cause) {
      toast.error(`Couldn't restore v${target}`, {
        description: getApiErrorMessage(cause, "Try again in a moment."),
      });
    } finally {
      setRestoring(null);
    }
  };

  return (
    <SidePanel
      label="Version history"
      onClose={onClose}
      side="right"
      subtitle="Each save is a version"
      title="Version history"
    >
      {restoredNote ? (
        <div className="text-wz-accent-4 mx-3.5 mt-3 rounded-[10px] border border-[color-mix(in_srgb,var(--wz-accent)_25%,transparent)] bg-[color-mix(in_srgb,var(--wz-accent)_8%,transparent)] px-3 py-2.5 text-[13px]">
          {restoredNote}
        </div>
      ) : null}
      <ul
        aria-label="Versions"
        className="min-h-0 flex-1 overflow-y-auto pt-1.5"
      >
        {isDirty ? (
          <VersionRow
            dot="bg-wz-amber"
            label="Unsaved changes"
            meta="Only on this screen until you save"
          />
        ) : null}
        {versions.data?.map((entry) => {
          const current = entry.version === version;
          const stores = activeStores.get(entry.id) ?? [];
          const meta = [
            entry.createdByName ?? "Someone",
            formatRelative(entry.createdAt),
            stores.length > 0 ? `Active on ${stores.join(", ")}` : "",
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <VersionRow
              dot={current ? "bg-wz-green" : "bg-wz-faint"}
              key={entry.id}
              label={`v${entry.version}${current ? " · current" : ""}`}
              meta={meta}
            >
              {canManage && !current ? (
                <Button
                  aria-busy={restoring === entry.version}
                  aria-label={`Restore v${entry.version}`}
                  className="h-[26px] px-2 text-xs"
                  disabled={restoring !== null}
                  onClick={() => restore(entry.version)}
                  type="button"
                  variant="secondary"
                >
                  {restoring === entry.version ? "Restoring…" : "Restore"}
                </Button>
              ) : null}
            </VersionRow>
          );
        })}
      </ul>
      {versions.isPending ? (
        <p className="text-wz-fg-4 px-3.5 py-3 text-[13px]">
          Loading versions…
        </p>
      ) : null}
      {versions.isError ? (
        <p className="text-wz-red-3 px-3.5 py-3 text-[13px]">
          Couldn't load the version history.
        </p>
      ) : null}
    </SidePanel>
  );
}

const VersionRow = ({
  children,
  dot,
  label,
  meta,
}: {
  children?: ReactNode;
  dot: string;
  label: string;
  meta: string;
}) => (
  <li className="border-wz-line-1 hover:bg-wz-subtle flex items-center gap-2.5 border-t px-3.5 py-2.5 first:border-t-0">
    <span className={cn("size-2 flex-none rounded-full", dot)} />
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="font-medium">{label}</span>
      <span className="text-wz-fg-4 text-xs">{meta}</span>
    </span>
    {children}
  </li>
);
