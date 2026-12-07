"use client";

import { ErrorAlert, InlineAlert } from "@repo/design-system";
import type { ReactNode } from "react";
import { Field } from "../../lib/form-parts";
import { OptionSelect } from "../../lib/option-select";
import { JsonField, SchemaForm } from "../../lib/schema-form";
import { actionOptions, actionSchema, paramsToSend } from "./action-form";
import type { CodeFunction } from "./use-function-editor";

type Params = Record<string, unknown>;

const ParamsNotice = ({ fn }: { fn: CodeFunction }) => {
  if (fn.paramsError) {
    return (
      <InlineAlert title="Source inspection needs attention." tone="warning">
        <span className="font-mono text-xs whitespace-pre-wrap">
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

/** What the next run does: its action and parameters. The dock runs it. */
export function RunTab({
  actionKey,
  onActionChange,
  canRun,
  error,
  fn,
  isBusy,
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
  onValuesChange: (values: Params) => void;
  /** How the function's packages stand, shown above the form. */
  packages?: ReactNode;
  values: Params;
}) {
  const schema = actionSchema(fn, actionKey);
  const options = actionOptions(fn);
  const hasFields = schema && Object.keys(schema.properties).length > 0;

  return (
    <div className="flex flex-col gap-[18px] p-4">
      {packages}
      {fn.actions.length > 0 ? (
        <Field label="Action">
          <OptionSelect
            aria-label="Action"
            className="h-9"
            disabled={isBusy}
            onValueChange={onActionChange}
            options={options}
            value={actionKey}
          />
          <span className="text-wz-fg-4 font-mono text-[12px]">
            {actionKey || "main"}
          </span>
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
        <p className="text-wz-fg-4 m-0 text-[13px]">
          <code className="font-mono">{actionKey || "main"}</code> takes no
          parameters.
        </p>
      ) : null}
      {error ? <ErrorAlert message={error} title="Not started." /> : null}
      {canRun ? null : (
        <p className="text-wz-fg-4 m-0 text-[13px]">
          You need the <strong>Run functions</strong> permission to run it.
        </p>
      )}
    </div>
  );
}
