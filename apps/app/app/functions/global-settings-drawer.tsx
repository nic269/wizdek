"use client";

import { apiClient } from "@repo/api/client";
import { Button } from "@repo/design-system";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import {
  AddVariableForm,
  useVariables,
  VariableRow,
  type VariablesSource,
  VariablesStatus,
} from "./variables-editor";

export const globalVariablesSource = (
  organizationId: string
): VariablesSource => ({
  list: async () =>
    (await apiClient.functions.listGlobalEnvVars({ organizationId })).data,
  queryKey: ["function-global-env-vars", organizationId],
  remove: (name) =>
    apiClient.functions.deleteGlobalEnvVar({ name, organizationId }),
  set: (name, value, secret) =>
    apiClient.functions.setGlobalEnvVar({
      name,
      organizationId,
      secret,
      value,
    }),
});

/** Variables shared by every function of the organization. */
export function GlobalSettingsDrawer({
  canManage,
  onOpenChange,
  open,
  organizationId,
}: {
  canManage: boolean;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  organizationId: string;
}) {
  const source = globalVariablesSource(organizationId);
  const { query } = useVariables(source);
  const variables = query.data ?? [];
  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-[min(520px,calc(100%-16px))]"
        side="right"
      >
        <SheetHeader>
          <SheetTitle>Global variables</SheetTitle>
          <SheetDescription>
            Shared by every function in this organization. A function's own
            variable with the same name takes the place of a global one.
          </SheetDescription>
        </SheetHeader>
        <SheetBody>
          <div className="flex flex-col">
            <VariablesStatus empty="No variables yet." query={query} />
            {variables.map((variable) => (
              <VariableRow
                canManage={canManage}
                key={variable.name}
                source={source}
                variable={variable}
              />
            ))}
          </div>
          {canManage ? (
            <AddVariableForm
              source={source}
              taken={variables.map((variable) => variable.name)}
            />
          ) : (
            <p className="text-wz-fg-4 text-[13px]">
              You need the <strong>Create and edit functions</strong> permission
              to change variables.
            </p>
          )}
        </SheetBody>
        <SheetFooter>
          <Button onClick={() => onOpenChange(false)} variant="secondary">
            Done
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
