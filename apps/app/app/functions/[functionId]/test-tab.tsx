"use client";

import { Button, ErrorAlert, InlineAlert, Play } from "@repo/design-system";
import type { ReactNode } from "react";
import { Field } from "../../lib/form-parts";
import { OptionSelect } from "../../lib/option-select";
import { JsonField, SchemaForm } from "../../lib/schema-form";
import { actionSchema, paramsToSend } from "./action-form";
import type { CodeFunction } from "./use-function-editor";

type Params = Record<string, unknown>;

const ParamsNotice = ({ fn }: { fn: CodeFunction }) => {
  if (fn.paramsError) {
    return (
      <InlineAlert title="Source inspection needs attention." tone="warning">
        <span className="whitespace-pre-wrap font-mono text-xs">
          {fn.paramsError}
        </span>
        {fn.paramsSchema || fn.actions.length ? null : (
          <span className="mt-1 block">
            If the saved code defines main, enter its parameters as JSON below.
          </span>
        )}
      </InlineAlert>
    );
  }
  if (fn.paramsStale) {
    return (
      <InlineAlert title="The parameters may be out of date." tone="warning">
        The runner could not read the latest source. They refresh the next time
        the files are saved while the runner answers.
      </InlineAlert>
    );
  }
  return null;
};

export function TestTab({
  actionKey,
  onActionChange,
  canRun,
  error,
  fn,
  isBusy,
  isDirty,
  onRun,
  onValuesChange,
  packages,
  values,
}: {
  actionKey: string;
  onActionChange: (key: string) => void;
  canRun: boolean;
  error: string | null;
  fn: CodeFunction;
  isBusy: boolean;
  isDirty: boolean;
  onRun: () => void;
  onValuesChange: (values: Params) => void;
  /** How the function's packages stand, shown above the form. */
  packages?: ReactNode;
  values: Params;
}) {
  const schema = actionSchema(fn, actionKey);
  const options = [
    ...(fn.paramsSchema ? [{ label: "main", value: "" }] : []),
    ...fn.actions.map(({ key, label }) => ({ label, value: key })),
  ];
  const hasFields = schema && Object.keys(schema.properties).length > 0;

  return (
    <div className="space-y-4 p-4">
      {packages}
      {fn.actions.length > 0 ? (
        <Field label="Action">
          <OptionSelect
            aria-label="Action"
            disabled={isBusy}
            onValueChange={onActionChange}
            options={options}
            value={actionKey}
          />
        </Field>
      ) : null}
      <ParamsNotice fn={fn} />
      {schema ? null : (
        <JsonField
          disabled={!canRun}
          label="Parameters as JSON"
          onChange={(value) =>
            onValuesChange(
              value && typeof value === "object" && !Array.isArray(value)
                ? (value as Params)
                : {}
            )
          }
          rows={8}
          value={values}
        />
      )}
      {schema && hasFields ? (
        <SchemaForm
          disabled={!canRun}
          onChange={onValuesChange}
          schema={schema}
          values={paramsToSend(schema, values)}
        />
      ) : null}
      {schema && !hasFields ? (
        <p className="text-[13px] text-muted-foreground">
          <code className="font-mono">{actionKey || "main"}</code> takes no
          parameters.
        </p>
      ) : null}
      {error ? <ErrorAlert message={error} title="Not started." /> : null}
      {canRun ? (
        <Button
          aria-keyshortcuts="Meta+Enter"
          className="w-full"
          disabled={isBusy}
          onClick={onRun}
          type="button"
        >
          <Play className="size-[13px]" />
          {isDirty ? "Save and run" : "Run"}
          <kbd className="font-medium text-[10.5px] opacity-70">⌘↵</kbd>
        </Button>
      ) : (
        <p className="text-[12.5px] text-muted-foreground">
          You need the <strong>Run functions</strong> permission to run it.
        </p>
      )}
    </div>
  );
}
