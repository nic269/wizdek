"use client";

import { apiClient } from "@repo/api/client";
import { useQuery } from "@tanstack/react-query";

export type SavedQuery = Awaited<
  ReturnType<typeof apiClient.savedQueries.list>
>["data"][number];

export const savedQueriesKey = (organizationId: string | null) => [
  "saved-queries",
  organizationId,
];

/** The organization's saved queries, shared by the console and the sidebar. */
export const useSavedQueries = (
  organizationId: string | null,
  enabled = true
) =>
  useQuery({
    enabled: Boolean(organizationId) && enabled,
    queryFn: async () =>
      (
        await apiClient.savedQueries.list({
          organizationId: organizationId ?? "",
        })
      ).data,
    queryKey: savedQueriesKey(organizationId),
  });

/** Opens a saved query in a console tab. */
export const savedQueryHref = (savedQueryId: string) =>
  `/graphql?saved=${encodeURIComponent(savedQueryId)}`;
