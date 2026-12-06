"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import type { AppShellListGroup, AppShellListItem } from "@repo/design-system";
import { toast } from "@repo/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { formatAge } from "../lib/format";
import { useConsoleBridge } from "./console-bridge";
import { operationOf } from "./operation-kind";
import {
  type SavedQuery,
  savedQueriesKey,
  savedQueryHref,
  useSavedQueries,
} from "./saved-queries";

/**
 * The console's sidebar list: the organization's saved queries, shared ones
 * first and the user's own under Mine. Rename and Delete show to the author
 * and to anyone who manages stores, as the API allows.
 */
export const useSavedQueryGroups = ({
  canManage,
  enabled,
  organizationId,
  organizationName,
  userId,
}: {
  canManage: boolean;
  enabled: boolean;
  organizationId: string | null;
  organizationName: string;
  userId: string;
}): AppShellListGroup[] => {
  const saved = useSavedQueries(organizationId, enabled).data;
  const { activeSavedId, freshSavedId } = useConsoleBridge();
  const queryClient = useQueryClient();
  const router = useRouter();

  return useMemo(() => {
    if (!(enabled && organizationId && saved)) {
      return [];
    }
    const refresh = () =>
      queryClient.invalidateQueries({
        queryKey: savedQueriesKey(organizationId),
      });

    const rename = async (query: SavedQuery, name: string) => {
      if (name === query.name) {
        return true;
      }
      try {
        await apiClient.savedQueries.update({
          name,
          organizationId,
          savedQueryId: query.id,
        });
        await refresh();
        return true;
      } catch (cause) {
        toast.error(`Couldn't rename ${query.name}`, {
          description: getApiErrorMessage(cause, "Try again."),
        });
        return false;
      }
    };

    const restore = async (query: SavedQuery) => {
      try {
        await apiClient.savedQueries.create({
          name: query.name,
          organizationId,
          query: query.query,
          ...(query.variables ? { variables: query.variables } : {}),
        });
        await refresh();
      } catch (cause) {
        toast.error(`Couldn't restore ${query.name}`, {
          description: getApiErrorMessage(cause, "Try again."),
        });
      }
    };

    const remove = async (query: SavedQuery) => {
      try {
        await apiClient.savedQueries.delete({
          organizationId,
          savedQueryId: query.id,
        });
      } catch (cause) {
        toast.error(`Couldn't delete ${query.name}`, {
          description: getApiErrorMessage(cause, "Try again."),
        });
        return;
      }
      await refresh();
      toast("Query deleted", {
        action: { label: "Undo", onClick: () => restore(query) },
        description: `${query.name} was removed for everyone in ${organizationName}.`,
      });
    };

    const toItem = (query: SavedQuery): AppShellListItem => {
      const { kind } = operationOf(query.query);
      const editable = canManage || query.createdById === userId;
      return {
        actions: [
          {
            label: "Open",
            onSelect: () => router.push(savedQueryHref(query.id)),
          },
          ...(editable
            ? [
                { label: "Rename", onSelect: () => undefined, rename: true },
                {
                  danger: true,
                  label: "Delete",
                  onSelect: () => {
                    remove(query).catch(() => undefined);
                  },
                },
              ]
            : []),
        ],
        current: query.id === activeSavedId,
        flash: query.id === freshSavedId,
        href: savedQueryHref(query.id),
        id: query.id,
        kind:
          kind === "mutation"
            ? { label: "M", tone: "amber" }
            : { label: "Q", tone: "accent" },
        meta: formatAge(query.updatedAt),
        name: query.name,
        ...(editable
          ? { onRename: (name: string) => rename(query, name) }
          : {}),
      };
    };

    const byName = [...saved].sort((a, b) => a.name.localeCompare(b.name));
    return [
      {
        items: byName
          .filter(({ createdById }) => createdById !== userId)
          .map(toItem),
        label: `Shared in ${organizationName}`,
      },
      {
        items: byName
          .filter(({ createdById }) => createdById === userId)
          .map(toItem),
        label: "Mine",
      },
    ];
  }, [
    activeSavedId,
    canManage,
    enabled,
    freshSavedId,
    organizationId,
    organizationName,
    queryClient,
    router,
    saved,
    userId,
  ]);
};
