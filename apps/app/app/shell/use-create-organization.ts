"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import { toast } from "@repo/design-system";
import { useState } from "react";
import { useActiveOrganization } from "../lib/active-organization";

/**
 * Creates an organization and switches to it. The switcher showing the new
 * organization is the confirmation, so success raises no toast; a failure
 * shows under the name and in a toast.
 */
export const useCreateOrganization = () => {
  const { organizations, refresh, setOrganizationId } = useActiveOrganization();
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  const create = async (rawName: string) => {
    const name = rawName.trim();
    if (!name) {
      setError("Enter a name.");
      return false;
    }
    if (
      organizations.some(
        (organization) => organization.name.toLowerCase() === name.toLowerCase()
      )
    ) {
      setError("You already have an organization with this name.");
      return false;
    }
    setError(null);
    setIsPending(true);
    try {
      const { data } = await apiClient.organizations.create({ name });
      await refresh();
      setOrganizationId(data.id);
      return true;
    } catch (cause) {
      const message = getApiErrorMessage(
        cause,
        "Could not create the organization."
      );
      setError(message);
      toast.error(message);
      return false;
    } finally {
      setIsPending(false);
    }
  };

  return { clearError: () => setError(null), create, error, isPending };
};
