"use client";

import { getApiErrorMessage } from "@repo/api/client";
import {
  Button,
  ErrorAlert,
  Input,
  notifyAction,
  SecretInput,
  Trash2,
} from "@repo/design-system";
import { ENV_VAR_LIMITS, envVarNameProblem } from "@repo/functions/definition";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useState } from "react";
import { Field } from "../lib/form-parts";
import { formatRelative } from "../lib/format";

export interface VariablesSource {
  list: () => Promise<{ name: string; updatedAt: Date | string }[]>;
  queryKey: readonly unknown[];
  remove: (name: string) => Promise<unknown>;
  set: (name: string, value: string) => Promise<unknown>;
}

/**
 * A list of variables: names only, since values are write-only. Runs read
 * them from their environment.
 */
export function VariablesEditor({
  canManage,
  intro,
  source,
}: {
  canManage: boolean;
  /** Shown under the standard explanation. */
  intro?: ReactNode;
  source: VariablesSource;
}) {
  const queryClient = useQueryClient();
  const variables = useQuery({
    queryFn: source.list,
    queryKey: source.queryKey,
  });
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: source.queryKey });
  const nameProblem = name ? envVarNameProblem(name) : null;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsSaving(true);
    try {
      await notifyAction(source.set(name, value), {
        error: "Could not save the variable",
        loading: "Saving variable…",
        success: "Variable saved",
      });
      setName("");
      setValue("");
      await refresh();
    } catch (cause) {
      setError(getApiErrorMessage(cause, "Could not save the variable."));
    } finally {
      setIsSaving(false);
    }
  };

  const remove = async (variable: string) => {
    setRemoving(variable);
    try {
      await notifyAction(source.remove(variable), {
        error: "Could not delete the variable",
        loading: "Deleting variable…",
        success: "Variable deleted",
      });
      await refresh();
    } catch {
      // The action toast reports the error.
    } finally {
      setRemoving(null);
    }
  };

  return (
    <div className="space-y-4 p-4">
      <p className="text-muted-foreground text-sm">
        Runs read these from their environment, e.g.{" "}
        <code className="font-mono">process.env.API_KEY</code> or{" "}
        <code className="font-mono">os.environ["API_KEY"]</code>. Values are
        stored encrypted, never shown again, and replaced with{" "}
        <code className="font-mono">[redacted]</code> in stored output.
      </p>
      {intro}
      {variables.error ? (
        <ErrorAlert
          message={getApiErrorMessage(
            variables.error,
            "Could not load the variables."
          )}
          title="Not loaded."
        />
      ) : null}
      {variables.data && variables.data.length > 0 ? (
        <ul className="divide-border border-border divide-y rounded-md border">
          {variables.data.map((variable) => (
            <li
              className="flex items-center justify-between gap-2 px-3 py-2"
              data-testid="env-var"
              key={variable.name}
            >
              <div className="min-w-0">
                <p className="truncate font-mono text-sm">{variable.name}</p>
                <p className="text-muted-foreground text-xs">
                  Set {formatRelative(variable.updatedAt)}
                </p>
              </div>
              {canManage ? (
                <div className="flex shrink-0 gap-1">
                  <Button
                    onClick={() => setName(variable.name)}
                    size="sm"
                    type="button"
                    variant="ghost"
                  >
                    Replace
                  </Button>
                  <Button
                    aria-label={`Delete ${variable.name}`}
                    disabled={removing === variable.name}
                    onClick={() => remove(variable.name)}
                    size="sm"
                    type="button"
                    variant="ghost"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {variables.data?.length === 0 ? (
        <p className="text-muted-foreground text-sm">No variables yet.</p>
      ) : null}
      {canManage ? (
        <form className="space-y-3" onSubmit={submit}>
          <Field
            hint={nameProblem ?? "Capital letters, digits and underscores."}
            label="Name"
          >
            <Input
              aria-label="Variable name"
              className="font-mono"
              maxLength={ENV_VAR_LIMITS.nameLength}
              onChange={(event) => setName(event.target.value.toUpperCase())}
              placeholder="API_KEY"
              value={name}
            />
          </Field>
          <Field label="Value">
            <SecretInput
              aria-label="Variable value"
              onChange={(event) => setValue(event.target.value)}
              value={value}
            />
          </Field>
          {error ? <ErrorAlert message={error} title="Not saved." /> : null}
          <Button
            disabled={isSaving || !name || !value || nameProblem !== null}
            size="sm"
            type="submit"
          >
            {isSaving ? "Saving…" : "Save variable"}
          </Button>
        </form>
      ) : (
        <p className="text-muted-foreground text-sm">
          You need the <strong>Manage functions</strong> permission to change
          variables.
        </p>
      )}
    </div>
  );
}
