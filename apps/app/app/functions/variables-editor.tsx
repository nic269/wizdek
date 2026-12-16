"use client";

import { getApiErrorMessage } from "@repo/api/client";
import {
  Button,
  Check,
  cn,
  Input,
  LoaderCircle,
  PencilLine,
  Plus,
  Trash2,
  toast,
} from "@repo/design-system";
import { Switch } from "@repo/design-system/components/ui/switch";
import { ENV_VAR_LIMITS, envVarNameProblem } from "@repo/functions/definition";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { formatRelative } from "../lib/format";

export interface Variable {
  name: string;
  secret: boolean;
  updatedAt: Date | string;
  updatedByName: string | null;
  /** Null for a secret. */
  value: string | null;
}

export interface VariablesSource {
  list: () => Promise<Variable[]>;
  queryKey: readonly unknown[];
  remove: (name: string) => Promise<unknown>;
  /** Without `secret`, an existing variable keeps its kind. */
  set: (name: string, value: string, secret?: boolean) => Promise<unknown>;
}

const MASK = "••••••••";
const DONE_MS = 1500;

/** "Updated by Anh · 3 days ago". */
export const variableMeta = (variable: Variable) =>
  `Updated${variable.updatedByName ? ` by ${variable.updatedByName}` : ""} · ${formatRelative(variable.updatedAt)}`;

export const useVariables = (source: VariablesSource) => {
  const queryClient = useQueryClient();
  const query = useQuery({ queryFn: source.list, queryKey: source.queryKey });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: source.queryKey });
  return { query, refresh };
};

const Badge = ({
  children,
  tone,
}: {
  children: ReactNode;
  tone: "amber" | "neutral";
}) => (
  <span
    className={cn(
      "inline-flex h-5 items-center rounded-full px-[7px] text-[11px] font-medium whitespace-nowrap",
      tone === "amber"
        ? "text-wz-amber-2 bg-[color-mix(in_srgb,var(--wz-amber)_10%,transparent)]"
        : "text-wz-fg-3 bg-wz-line-2"
    )}
  >
    {children}
  </span>
);

/** The "Secret" switch of the add and edit forms. */
const SecretSwitch = ({
  checked,
  onCheckedChange,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) => (
  // biome-ignore lint/a11y/noLabelWithoutControl: the switch inside is the control
  <label className="text-wz-fg-2 inline-flex cursor-pointer items-center gap-2 text-[12.5px] select-none max-xl:min-h-10">
    <Switch checked={checked} onCheckedChange={onCheckedChange} size="sm" />
    Secret
  </label>
);

/** The masked secret, or the plain value. */
export const ValueText = ({ variable }: { variable: Variable }) =>
  variable.secret ? (
    <span
      aria-label="Secret value"
      className="text-wz-fg-6 font-mono text-[13px] tracking-[2px]"
      role="img"
    >
      {MASK}
    </span>
  ) : (
    <span
      className="text-wz-fg-3 max-w-[45%] truncate font-mono text-[12.5px]"
      title={variable.value ?? undefined}
    >
      {variable.value}
    </span>
  );

/** Edit or Replace, then Delete; icon buttons in the compact row. */
const RowActions = ({
  compact,
  editLabel,
  name,
  onDelete,
  onEdit,
}: {
  compact: boolean;
  editLabel: string;
  name: string;
  onDelete: () => void;
  onEdit: () => void;
}) => (
  <>
    {compact ? (
      <Button
        aria-label={`${editLabel} ${name}`}
        className="size-7 p-0"
        onClick={onEdit}
        variant="ghost"
      >
        <PencilLine aria-hidden="true" />
      </Button>
    ) : (
      <Button
        className="h-7 px-2.5 text-[12.5px]"
        onClick={onEdit}
        variant="secondary"
      >
        {editLabel}
      </Button>
    )}
    <Button
      aria-label={`Delete ${name}`}
      className={cn("size-7 p-0", compact ? null : "text-wz-red-3")}
      onClick={onDelete}
      variant="ghost"
    >
      <Trash2 aria-hidden="true" />
    </Button>
  </>
);

/**
 * A new value for a variable. A plain value starts filled in and can be made
 * secret; a secret starts empty and stays secret.
 */
const EditValueForm = ({
  onCancel,
  onSaved,
  source,
  variable,
}: {
  onCancel: () => void;
  onSaved: () => void;
  source: VariablesSource;
  variable: Variable;
}) => {
  const { refresh } = useVariables(source);
  const [draft, setDraft] = useState(variable.value ?? "");
  const [makeSecret, setMakeSecret] = useState(false);
  const [busy, setBusy] = useState(false);
  const { name, secret } = variable;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft || busy) {
      return;
    }
    setBusy(true);
    try {
      await source.set(name, draft, secret ? undefined : makeSecret);
      await refresh();
      onSaved();
    } catch (cause) {
      toast.error(`Couldn't save ${name}`, {
        description: getApiErrorMessage(cause, "Try again."),
      });
      setBusy(false);
    }
  };

  return (
    <form className="flex items-center gap-1.5" onSubmit={save}>
      <Input
        aria-label={`New value for ${name}`}
        autoComplete="off"
        autoFocus
        className="h-8 flex-1 font-mono text-[12.5px]"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            onCancel();
          }
        }}
        placeholder={secret ? "New value" : "Value"}
        value={draft}
      />
      {secret ? null : (
        <SecretSwitch checked={makeSecret} onCheckedChange={setMakeSecret} />
      )}
      <Button className="h-8" onClick={onCancel} type="button" variant="ghost">
        Cancel
      </Button>
      <Button
        aria-busy={busy}
        className="h-8 min-w-[72px]"
        disabled={busy || !draft}
        type="submit"
      >
        {busy ? (
          <LoaderCircle aria-hidden="true" className="animate-spin" />
        ) : (
          "Save"
        )}
      </Button>
    </form>
  );
};

type RowMode = "idle" | "editing" | "confirming" | "done";

/**
 * One variable: its name, who set it, its value (masked for a secret), and
 * inline Edit or Replace, and Delete. A secret's value is write-only, so
 * Replace asks for a new one; a plain value is edited in place and can be
 * made secret.
 */
export function VariableRow({
  badge,
  canManage,
  compact = false,
  source,
  variable,
}: {
  /** A note next to the name, such as "Overrides global". */
  badge?: string | undefined;
  canManage: boolean;
  /** The settings drawer's tighter row with icon buttons. */
  compact?: boolean;
  source: VariablesSource;
  variable: Variable;
}) {
  const { refresh } = useVariables(source);
  const [mode, setMode] = useState<RowMode>("idle");
  const [busy, setBusy] = useState(false);
  const { secret } = variable;
  const editLabel = secret ? "Replace" : "Edit";

  useEffect(() => {
    if (mode !== "done") {
      return;
    }
    const timer = setTimeout(() => setMode("idle"), DONE_MS);
    return () => clearTimeout(timer);
  }, [mode]);

  const remove = async () => {
    setBusy(true);
    try {
      await source.remove(variable.name);
      await refresh();
    } catch (cause) {
      toast.error(`Couldn't delete ${variable.name}`, {
        description: getApiErrorMessage(cause, "Try again."),
      });
      setBusy(false);
      setMode("idle");
    }
  };

  const small = "h-7 px-2.5 text-[12.5px]";
  return (
    <div
      className={cn(
        "border-wz-active flex flex-col gap-2 border-t first:border-t-0",
        compact ? "px-3 py-2.5" : "px-0.5 py-3"
      )}
      data-testid="env-var"
    >
      <div className="flex min-h-7 items-center gap-2.5">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "font-mono font-medium",
                compact ? "text-[12.5px]" : "text-[13px]"
              )}
            >
              {variable.name}
            </span>
            {badge ? <Badge tone="amber">{badge}</Badge> : null}
          </span>
          <span className="text-wz-fg-4 text-[12px]">
            {variableMeta(variable)}
          </span>
        </span>
        {mode === "idle" || (mode === "editing" && secret) ? (
          <ValueText variable={variable} />
        ) : null}
        {mode === "idle" && canManage ? (
          <RowActions
            compact={compact}
            editLabel={editLabel}
            name={variable.name}
            onDelete={() => setMode("confirming")}
            onEdit={() => setMode("editing")}
          />
        ) : null}
        {mode === "done" ? (
          <span className="wz-swap text-wz-green-2 gap-1.5 text-[13px]">
            <Check aria-hidden="true" className="size-3.5" />
            {secret ? "Replaced" : "Saved"}
          </span>
        ) : null}
        {mode === "confirming" ? (
          <>
            <Button
              className={small}
              disabled={busy}
              onClick={() => setMode("idle")}
              variant="ghost"
            >
              Keep
            </Button>
            <Button
              aria-busy={busy}
              className={small}
              disabled={busy}
              onClick={() => {
                remove().catch(() => undefined);
              }}
              variant="danger"
            >
              Delete
            </Button>
          </>
        ) : null}
      </div>
      {mode === "editing" ? (
        <EditValueForm
          onCancel={() => setMode("idle")}
          onSaved={() => setMode("done")}
          source={source}
          variable={variable}
        />
      ) : null}
    </div>
  );
}

/** "Read it with process.env.NAME or os.environ["NAME"]." */
const readHint = (name: string) =>
  `process.env.${name || "API_KEY"} or os.environ["${name || "API_KEY"}"]`;

/**
 * The name and value of a new variable. `taken` names already in this list;
 * `warnFor` names that the new one would take the place of.
 */
export function AddVariableForm({
  compact = false,
  onCancel,
  onDone,
  source,
  taken,
  warnFor = [],
}: {
  compact?: boolean;
  onCancel?: (() => void) | undefined;
  onDone?: (() => void) | undefined;
  source: VariablesSource;
  taken: readonly string[];
  warnFor?: readonly string[];
}) {
  const { refresh } = useVariables(source);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [secret, setSecret] = useState(true);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const trimmed = name.trim();
  let problem: string | null = null;
  if (!trimmed) {
    problem = "Enter a name.";
  } else if (taken.includes(trimmed)) {
    problem = `${trimmed} already exists. Replace it instead.`;
  } else {
    problem = envVarNameProblem(trimmed);
  }
  if (!(problem || value)) {
    problem = "Enter a value.";
  }
  const nameBad = tried && Boolean(problem) && problem !== "Enter a value.";
  const valueBad = tried && problem === "Enter a value.";
  const warn = warnFor.includes(trimmed)
    ? `Takes the place of the global ${trimmed} for this function only.`
    : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (problem || busy) {
      return;
    }
    setBusy(true);
    try {
      await source.set(trimmed, value, secret);
      await refresh();
      setName("");
      setValue("");
      setSecret(true);
      setTried(false);
      onDone?.();
    } catch (cause) {
      toast.error(`Couldn't add ${trimmed}`, {
        description: getApiErrorMessage(cause, "Try again."),
      });
    } finally {
      setBusy(false);
    }
  };

  const inputClass = cn("font-mono text-[12.5px]", compact ? "h-8" : "h-9");
  return (
    <form
      className={cn(
        "flex flex-col gap-2.5",
        compact
          ? "wz-up bg-wz-subtle border-wz-active border-t p-3 first:border-t-0"
          : "bg-wz-subtle border-wz-line-2 rounded-[12px] border p-3.5"
      )}
      onSubmit={submit}
    >
      {compact ? null : (
        <span className="text-[13px] font-medium">Add a variable</span>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Input
          aria-invalid={nameBad}
          aria-label="Variable name"
          autoFocus={compact}
          className={inputClass}
          maxLength={ENV_VAR_LIMITS.nameLength}
          onChange={(event) =>
            setName(event.target.value.toUpperCase().replace(/[\s-]+/g, "_"))
          }
          placeholder="API_KEY"
          value={name}
        />
        <Input
          aria-invalid={valueBad}
          aria-label="Variable value"
          autoComplete="off"
          className={inputClass}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Value"
          value={value}
        />
      </div>
      {tried && problem ? (
        <span className="text-wz-red-3 text-[12px]" role="alert">
          {problem}
        </span>
      ) : null}
      {warn ? (
        <span className="text-wz-amber-2 text-[12px]">{warn}</span>
      ) : null}
      <span className="text-wz-fg-4 text-[12px]">
        {secret
          ? "Encrypted, never shown again and hidden from run logs."
          : "Plain: anyone who can open functions sees the value."}{" "}
        Read it with <code className="font-mono">{readHint(trimmed)}</code>.
      </span>
      <div className="flex items-center gap-2">
        <span className="flex-1">
          <SecretSwitch checked={secret} onCheckedChange={setSecret} />
        </span>
        {onCancel ? (
          <Button
            className="h-8"
            onClick={onCancel}
            type="button"
            variant="ghost"
          >
            Cancel
          </Button>
        ) : null}
        <Button
          aria-busy={busy}
          className="h-8"
          disabled={busy}
          type="submit"
          variant={compact ? "default" : "secondary"}
        >
          {busy ? (
            <LoaderCircle aria-hidden="true" className="animate-spin" />
          ) : (
            <Plus aria-hidden="true" />
          )}
          Add variable
        </Button>
      </div>
    </form>
  );
}

/** A list's loading, error and empty lines. */
export function VariablesStatus({
  empty,
  query,
}: {
  empty: string;
  query: ReturnType<typeof useVariables>["query"];
}) {
  if (query.isPending) {
    return (
      <p className="text-wz-fg-4 px-3 py-3.5 text-[13px]" role="status">
        Loading variables…
      </p>
    );
  }
  if (query.isError) {
    return (
      <div className="flex items-center gap-2 px-3 py-3.5 text-[13px]">
        <span className="text-wz-red-3 flex-1">
          {getApiErrorMessage(query.error, "Couldn't load the variables.")}
        </span>
        <Button
          className="h-7 px-2.5"
          onClick={() => query.refetch()}
          variant="secondary"
        >
          Try again
        </Button>
      </div>
    );
  }
  if (query.data.length === 0) {
    return <p className="text-wz-fg-4 px-3 py-3.5 text-[13px]">{empty}</p>;
  }
  return null;
}
