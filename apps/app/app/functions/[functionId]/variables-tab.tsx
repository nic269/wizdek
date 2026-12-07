"use client";

import { apiClient } from "@repo/api/client";
import { Button, cn, ExternalLink, KeyRound, Plus } from "@repo/design-system";
import Link from "next/link";
import { useState } from "react";
import { globalVariablesSource } from "../global-settings-drawer";
import {
  AddVariableForm,
  useVariables,
  ValueText,
  VariableRow,
  type VariablesSource,
  VariablesStatus,
  variableMeta,
} from "../variables-editor";

const functionVariablesSource = (functionId: string): VariablesSource => ({
  list: async () =>
    (await apiClient.functions.listEnvVars({ functionId })).data,
  queryKey: ["function-env-vars", functionId],
  remove: (name) => apiClient.functions.deleteEnvVar({ functionId, name }),
  set: (name, value, secret) =>
    apiClient.functions.setEnvVar({ functionId, name, secret, value }),
});

const SectionHead = ({
  action,
  hint,
  title,
}: {
  action?: React.ReactNode;
  hint: string;
  title: string;
}) => (
  <div className="flex items-start gap-3">
    <span className="flex flex-1 flex-col gap-0.5">
      <span className="text-[13px] font-medium">{title}</span>
      <span className="text-wz-fg-4 text-[12px]">{hint}</span>
    </span>
    {action}
  </div>
);

const CARD = "border-wz-fill overflow-hidden rounded-[12px] border";

/**
 * A function's own variables, which take the place of global ones with the
 * same name, and the global ones it also reads.
 */
export function VariablesTab({
  canManage,
  functionId,
  functionName,
  organizationId,
}: {
  canManage: boolean;
  functionId: string;
  functionName: string;
  organizationId: string;
}) {
  const own = functionVariablesSource(functionId);
  const global = globalVariablesSource(organizationId);
  const ownQuery = useVariables(own).query;
  const globalQuery = useVariables(global).query;
  const [adding, setAdding] = useState(false);
  const ownNames = (ownQuery.data ?? []).map((variable) => variable.name);
  const globalNames = (globalQuery.data ?? []).map((variable) => variable.name);

  return (
    <div className="flex flex-col gap-[18px]">
      <div className="flex flex-col gap-2">
        <SectionHead
          action={
            canManage && !adding ? (
              <Button
                className="h-[30px] px-2.5"
                onClick={() => setAdding(true)}
                variant="secondary"
              >
                <Plus aria-hidden="true" />
                Add variable
              </Button>
            ) : null
          }
          hint={`Only ${functionName} reads these. A variable here wins over a global one with the same name.`}
          title="This function"
        />
        <div className={CARD}>
          {ownQuery.data?.length === 0 && adding ? null : (
            <VariablesStatus
              empty="No variables for this function yet."
              query={ownQuery}
            />
          )}
          {(ownQuery.data ?? []).map((variable) => (
            <VariableRow
              badge={
                globalNames.includes(variable.name)
                  ? "Overrides global"
                  : undefined
              }
              canManage={canManage}
              compact
              key={variable.name}
              source={own}
              variable={variable}
            />
          ))}
          {adding ? (
            <AddVariableForm
              compact
              onCancel={() => setAdding(false)}
              onDone={() => setAdding(false)}
              source={own}
              taken={ownNames}
              warnFor={globalNames}
            />
          ) : null}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <SectionHead
          action={
            <Link
              className="text-wz-accent-2 hover:text-wz-accent-3 inline-flex items-center gap-1 text-[12.5px] whitespace-nowrap"
              href="/functions"
            >
              Manage on Functions
              <ExternalLink aria-hidden="true" className="size-3" />
            </Link>
          }
          hint="Shared by every function in this organization. Read-only here."
          title="Global variables"
        />
        <div className={CARD}>
          <VariablesStatus empty="No global variables." query={globalQuery} />
          {(globalQuery.data ?? []).map((variable) => {
            const overridden = ownNames.includes(variable.name);
            return (
              <div
                className="border-wz-active flex items-center gap-2.5 border-t px-3 py-2.5 first:border-t-0"
                key={variable.name}
              >
                <KeyRound
                  aria-hidden="true"
                  className="text-wz-fg-4 size-3.5 flex-none"
                />
                <span className="flex min-w-0 flex-1 flex-col gap-px">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={cn(
                        "font-mono text-[12.5px]",
                        overridden && "text-wz-fg-4"
                      )}
                    >
                      {variable.name}
                    </span>
                    {overridden ? (
                      <span className="text-wz-amber-2 inline-flex h-5 items-center rounded-full bg-[color-mix(in_srgb,var(--wz-amber)_10%,transparent)] px-[7px] text-[11px] font-medium">
                        Overridden here
                      </span>
                    ) : null}
                  </span>
                  <span className="text-wz-fg-4 text-[12px]">
                    {variableMeta(variable)}
                    {overridden ? ` · ${functionName} uses its own value` : ""}
                  </span>
                </span>
                <ValueText variable={variable} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
