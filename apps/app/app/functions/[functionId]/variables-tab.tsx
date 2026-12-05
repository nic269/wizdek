"use client";

import { apiClient } from "@repo/api/client";
import { VariablesEditor } from "../variables-editor";

/** A function's own variables; they take the place of global ones. */
export function VariablesTab({
  canManage,
  functionId,
}: {
  canManage: boolean;
  functionId: string;
}) {
  return (
    <VariablesEditor
      canManage={canManage}
      intro={
        <p className="text-muted-foreground text-sm">
          Global variables from the Functions page reach this function too. A
          variable here with the same name takes the place of the global one.
        </p>
      }
      source={{
        list: async () =>
          (await apiClient.functions.listEnvVars({ functionId })).data,
        queryKey: ["function-env-vars", functionId],
        remove: (name) =>
          apiClient.functions.deleteEnvVar({ functionId, name }),
        set: (name, value) =>
          apiClient.functions.setEnvVar({ functionId, name, value }),
      }}
    />
  );
}
