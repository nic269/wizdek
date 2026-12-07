"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Button,
  Check,
  CircleCheck,
  CircleX,
  cn,
  type Environment,
  Eye,
  EyeOff,
  InlineDelete,
  Input,
  LoaderCircle,
  TriangleAlert,
  toast,
} from "@repo/design-system";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@repo/design-system/components/ui/input-group";
import {
  RadioGroup,
  RadioGroupItem,
} from "@repo/design-system/components/ui/radio-group";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { Switch } from "@repo/design-system/components/ui/switch";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import {
  type DatabaseConnection,
  ENGINE_LABELS,
  failureHint,
  hostOf,
  sslFromUrl,
  urlProblem,
} from "./database-labels";

/** How long "Saved" shows before the drawer closes. */
const SAVED_HOLD_MS = 700;

const ENVIRONMENT_CHOICES: {
  description: string;
  dot: string;
  label: string;
  value: Environment;
}[] = [
  {
    description: "Live data",
    dot: "var(--wz-red)",
    label: "Production",
    value: "PROD",
  },
  {
    description: "Safe to test",
    dot: "var(--wz-cyan)",
    label: "Staging",
    value: "STAGING",
  },
  {
    description: "Local or personal",
    dot: "var(--wz-fg-6)",
    label: "Development",
    value: "DEV",
  },
];

type TestState =
  | { state: "idle" }
  | { host: string; state: "testing" }
  | { detail: string; key: string; state: "ok" }
  | { error: string; state: "fail" };

type SavePhase = "idle" | "busy" | "saved";

/** The domain reason an API error carries, such as CONNECTION_FAILED. */
const reasonOf = (error: unknown): string | undefined => {
  if (typeof error === "object" && error !== null && "data" in error) {
    const { data } = error as { data?: { reason?: unknown } };
    return typeof data?.reason === "string" ? data.reason : undefined;
  }
};

const CONNECTION_REASONS = new Set(["CONNECTION_FAILED", "INVALID_URL"]);

const testedDetail = (result: {
  databaseName: string;
  engine: DatabaseConnection["engine"];
  host: string;
  latencyMs: number | null;
  serverVersion: string | null;
}) =>
  [
    `${result.databaseName} on ${result.host}`,
    `${ENGINE_LABELS[result.engine]} ${result.serverVersion ?? ""}`.trim(),
    result.latencyMs === null ? null : `${result.latencyMs} ms`,
  ]
    .filter(Boolean)
    .join(" · ");

const EnvironmentCards = ({
  labelId,
  onChange,
  value,
}: {
  labelId: string;
  onChange: (value: Environment) => void;
  value: Environment;
}) => (
  <RadioGroup
    aria-labelledby={labelId}
    className="flex gap-2"
    onValueChange={(next) => onChange(next as Environment)}
    value={value}
  >
    {ENVIRONMENT_CHOICES.map((choice) => (
      // biome-ignore lint/a11y/noLabelWithoutControl: the RadioGroupItem inside is the control; the whole card selects it.
      <label
        className={cn(
          "bg-wz-panel border-wz-border text-wz-fg has-focus-visible:ring-wz-accent relative flex min-w-0 flex-1 cursor-pointer flex-col items-start gap-1 rounded-[10px] border px-3 py-2.5 has-focus-visible:ring-2",
          value === choice.value &&
            "border-[color-mix(in_srgb,var(--wz-accent)_55%,transparent)] bg-[color-mix(in_srgb,var(--wz-accent)_7%,transparent)]"
        )}
        key={choice.value}
      >
        <RadioGroupItem className="sr-only" value={choice.value} />
        <span className="flex items-center gap-2 text-[13px] font-medium">
          <span
            aria-hidden="true"
            className="size-[7px] rounded-full"
            style={{ background: choice.dot }}
          />
          {choice.label}
        </span>
        <span className="text-wz-fg-4 text-[12px]">{choice.description}</span>
      </label>
    ))}
  </RadioGroup>
);

const TestPanel = ({ test }: { test: TestState }) => {
  if (test.state === "testing") {
    return (
      <div
        className="wz-up bg-wz-subtle border-wz-border text-wz-fg-2 flex items-center gap-2.5 rounded-[10px] border p-3 text-[13px]"
        role="status"
      >
        <LoaderCircle
          aria-hidden="true"
          className="text-wz-fg-3 size-4 animate-spin"
        />
        <span>
          Connecting to{" "}
          <span className="font-mono text-[12.5px]">{test.host}</span>…
        </span>
      </div>
    );
  }
  if (test.state === "ok") {
    return (
      <div
        className="wz-up flex gap-2.5 rounded-[10px] border border-[color-mix(in_srgb,var(--wz-green)_25%,transparent)] bg-[color-mix(in_srgb,var(--wz-green)_7%,transparent)] p-3 text-[13px]"
        role="status"
      >
        <CircleCheck
          aria-hidden="true"
          className="text-wz-green-3 mt-px size-4 flex-none"
        />
        <span className="flex flex-col gap-0.5">
          <span className="text-wz-green-4 font-medium">Connection works</span>
          <span className="text-wz-fg-3">{test.detail}</span>
        </span>
      </div>
    );
  }
  if (test.state === "fail") {
    return (
      <div
        className="wz-up flex gap-2.5 rounded-[10px] border border-[color-mix(in_srgb,var(--wz-red)_25%,transparent)] bg-[color-mix(in_srgb,var(--wz-red)_8%,transparent)] p-3 text-[13px]"
        role="alert"
      >
        <CircleX
          aria-hidden="true"
          className="text-wz-red-3 mt-px size-4 flex-none"
        />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-wz-red-5 font-medium">
            Couldn’t connect. Nothing was saved.
          </span>
          <span className="text-wz-red-4 font-mono text-[12px] break-words">
            {test.error}
          </span>
          <span className="text-wz-fg-3">{failureHint(test.error)}</span>
        </span>
      </div>
    );
  }
  return null;
};

const DeleteConnection = ({
  connection,
  onDeleted,
}: {
  connection: DatabaseConnection;
  onDeleted: () => void;
}) => {
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    try {
      await apiClient.databaseConnections.delete({
        connectionId: connection.id,
      });
      onDeleted();
    } catch (cause) {
      toast.error(`Couldn't delete ${connection.name}`, {
        description: getApiErrorMessage(cause, "Try again."),
      });
      setBusy(false);
    }
  };
  return (
    <div className="border-wz-line-2 mt-auto flex items-center gap-3 border-t pt-4">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[13px] font-medium">Delete connection</span>
        <span className="text-wz-fg-4 text-[12px]">
          Removes the saved URL. Its backups are kept until you delete them.
        </span>
      </div>
      {busy ? (
        <LoaderCircle
          aria-label="Deleting connection"
          className="text-wz-fg-3 size-4 animate-spin"
        />
      ) : (
        <InlineDelete
          className="wz-tip-end"
          label="Delete connection"
          onConfirm={remove}
          tooltip="Delete"
        />
      )}
    </div>
  );
};

const nameHintOf = (name: string, taken: boolean, tried: boolean) => {
  if (taken) {
    return "A connection with this name already exists.";
  }
  if (tried && !name) {
    return "Give the connection a name.";
  }
  return "Shown in the sidebar and in backup files.";
};

const SaveLabel = ({
  busyLabel,
  idleLabel,
  phase,
}: {
  busyLabel: string;
  idleLabel: string;
  phase: SavePhase;
}) => {
  if (phase === "busy") {
    return (
      <span className="wz-swap gap-1.5" key="busy">
        <LoaderCircle aria-hidden="true" className="animate-spin" />
        {busyLabel}
      </span>
    );
  }
  if (phase === "saved") {
    return (
      <span className="wz-swap gap-1.5" key="saved">
        <Check aria-hidden="true" />
        Saved
      </span>
    );
  }
  return (
    <span className="wz-swap gap-1.5" key="idle">
      {idleLabel}
    </span>
  );
};

/** Tries the typed URL, or the saved connection when none was typed. */
const runConnectionTest = async ({
  connection,
  key,
  organizationId,
  requireSsl,
  url,
}: {
  connection: DatabaseConnection | null;
  key: string;
  organizationId: string;
  requireSsl: boolean;
  url: string;
}): Promise<TestState> => {
  try {
    if (url === "" && connection) {
      const { data } = await apiClient.databaseConnections.check({
        connectionId: connection.id,
      });
      if (data.lastCheckError) {
        return { error: data.lastCheckError, state: "fail" };
      }
      const detail = testedDetail({
        ...data,
        latencyMs: data.lastCheckLatencyMs,
      });
      return { detail, key, state: "ok" };
    }
    const { data } = await apiClient.databaseConnections.test({
      organizationId,
      requireSsl,
      url,
    });
    return { detail: testedDetail(data), key, state: "ok" };
  } catch (cause) {
    return {
      error: getApiErrorMessage(cause, "The connection failed."),
      state: "fail",
    };
  }
};

interface Draft {
  environment: Environment;
  name: string;
  requireSsl: boolean;
  url: string;
}

/** Creates the connection, or updates only what changed on an edit. */
const saveConnection = async (
  connection: DatabaseConnection | null,
  organizationId: string,
  draft: Draft
) => {
  if (!connection) {
    return (
      await apiClient.databaseConnections.create({ ...draft, organizationId })
    ).data;
  }
  return (
    await apiClient.databaseConnections.update({
      connectionId: connection.id,
      environment: draft.environment,
      name: draft.name,
      ...(draft.requireSsl === connection.requiresSsl
        ? {}
        : { requireSsl: draft.requireSsl }),
      ...(draft.url ? { url: draft.url } : {}),
    })
  ).data;
};

const FieldHint = ({
  children,
  id,
  invalid,
}: {
  children: string;
  id: string;
  invalid: boolean;
}) => (
  <span
    className={cn("text-[12px]", invalid ? "text-wz-red-3" : "text-wz-fg-4")}
    id={id}
  >
    {children}
  </span>
);

/**
 * The connection URL, masked because it carries the password, with a button
 * to show it while checking what was pasted.
 */
const UrlInput = ({
  describedBy,
  editing,
  id,
  invalid,
  onChange,
  value,
}: {
  describedBy: string;
  editing: boolean;
  id: string;
  invalid: boolean;
  onChange: (value: string) => void;
  value: string;
}) => {
  const [shown, setShown] = useState(false);
  return (
    <InputGroup className="h-9">
      <InputGroupInput
        aria-describedby={describedBy}
        aria-invalid={invalid}
        autoComplete="off"
        className="font-mono text-[12.5px]"
        id={id}
        onChange={(event) => onChange(event.target.value)}
        placeholder={
          editing
            ? "Leave blank to keep the current URL"
            : "postgres://user:password@host:5432/database"
        }
        spellCheck={false}
        type={shown ? "text" : "password"}
        value={value}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          aria-label={shown ? "Hide URL" : "Show URL"}
          aria-pressed={shown}
          className="wz-tip"
          onClick={() => setShown(!shown)}
          size="icon-xs"
        >
          {shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
};

const SslSwitch = ({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
    {/* biome-ignore lint/a11y/noLabelWithoutControl: the switch inside is the control */}
    <label className="text-wz-fg inline-flex cursor-pointer items-center gap-2 text-[13px] select-none">
      <Switch checked={checked} onCheckedChange={onChange} size="sm" />
      Require SSL
    </label>
    <span className="text-wz-fg-4 text-[12px]">
      Turn off only for a local database.
    </span>
  </div>
);

const ProductionWarning = () => (
  <div className="text-wz-amber-2 flex gap-2 rounded-[10px] border border-[color-mix(in_srgb,var(--wz-amber)_25%,transparent)] bg-[color-mix(in_srgb,var(--wz-amber)_8%,transparent)] px-3 py-2.5 text-[13px]">
    <TriangleAlert aria-hidden="true" className="mt-px size-4 flex-none" />
    <span>
      Production: SQL and restores run against live data. Use a read-only user
      unless you need to restore backups here.
    </span>
  </div>
);

const saveLabels = (editing: boolean, tested: boolean, url: string) => {
  if (editing) {
    return { busy: url ? "Testing…" : "Saving…", idle: "Save changes" };
  }
  return tested
    ? { busy: "Saving…", idle: "Save connection" }
    : { busy: "Testing…", idle: "Test and save" };
};

/**
 * Adds a connection, or edits one when `connection` is given. A connection is
 * tested before it's saved; Test connection tries it without saving.
 */
export function ConnectionDrawer({
  connection,
  existingNames,
  onDeleted,
  onOpenChange,
  onSaved,
  open,
  organizationId,
}: {
  /** The connection to edit; adds a new one when null. */
  connection: DatabaseConnection | null;
  existingNames: readonly string[];
  onDeleted: () => void;
  onOpenChange: (open: boolean) => void;
  onSaved: (connection: DatabaseConnection) => void;
  open: boolean;
  organizationId: string;
}) {
  const ids = useId();
  const editing = connection !== null;
  const [name, setName] = useState("");
  const [environment, setEnvironment] = useState<Environment>("DEV");
  const [url, setUrl] = useState("");
  const [requireSsl, setRequireSsl] = useState(true);
  const [sslTouched, setSslTouched] = useState(false);
  const [tried, setTried] = useState(false);
  const [test, setTest] = useState<TestState>({ state: "idle" });
  const [phase, setPhase] = useState<SavePhase>("idle");

  // Fills the form each time the drawer opens, not when a refetch hands it a
  // fresh copy of the same connection.
  const opened = useRef(false);
  useEffect(() => {
    if (!open) {
      opened.current = false;
      return;
    }
    if (opened.current) {
      return;
    }
    opened.current = true;
    setName(connection?.name ?? "");
    setEnvironment(connection?.environment ?? "DEV");
    setUrl("");
    setRequireSsl(connection?.requiresSsl ?? true);
    setSslTouched(false);
    setTried(false);
    setTest({ state: "idle" });
    setPhase("idle");
  }, [open, connection]);

  const trimmedName = name.trim();
  const taken =
    trimmedName !== "" &&
    trimmedName !== connection?.name &&
    existingNames.includes(trimmedName);
  const nameInvalid = taken || (tried && !trimmedName);
  const trimmedUrl = url.trim();
  // An edit may leave the URL blank to keep the saved one.
  const urlCheck = editing && trimmedUrl === "" ? null : urlProblem(trimmedUrl);
  const badUrl = tried || trimmedUrl !== "" ? urlCheck : null;
  const testKey = `${trimmedUrl}\n${requireSsl}`;
  const tested = test.state === "ok" && test.key === testKey;
  const busy = phase !== "idle" || test.state === "testing";
  const labels = saveLabels(editing, tested, trimmedUrl);

  const changeUrl = (next: string) => {
    setUrl(next);
    const implied = sslFromUrl(next);
    if (!sslTouched && implied !== null) {
      setRequireSsl(implied);
    }
  };

  const runTest = async () => {
    setTried(true);
    if (urlCheck) {
      return;
    }
    setTest({
      host: trimmedUrl ? hostOf(trimmedUrl) : (connection?.host ?? ""),
      state: "testing",
    });
    setTest(
      await runConnectionTest({
        connection,
        key: testKey,
        organizationId,
        requireSsl,
        url: trimmedUrl,
      })
    );
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (busy || !trimmedName || taken || urlCheck) {
      return;
    }
    setPhase("busy");
    try {
      const saved = await saveConnection(connection, organizationId, {
        environment,
        name: trimmedName,
        requireSsl,
        url: trimmedUrl,
      });
      setPhase("saved");
      window.setTimeout(() => onSaved(saved), SAVED_HOLD_MS);
    } catch (cause) {
      setPhase("idle");
      const message = getApiErrorMessage(cause, "Try again.");
      if (CONNECTION_REASONS.has(reasonOf(cause) ?? "")) {
        setTest({ error: message, state: "fail" });
        return;
      }
      toast.error(
        editing
          ? "Couldn't save the connection"
          : "Couldn't add the connection",
        { description: message }
      );
    }
  };

  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-[min(480px,calc(100%-16px))]"
        side="right"
      >
        <form
          className="flex min-h-0 flex-1 flex-col"
          noValidate
          onSubmit={save}
        >
          <SheetHeader>
            <SheetTitle>
              {connection ? `Edit ${connection.name}` : "Add a connection"}
            </SheetTitle>
            <SheetDescription>
              {connection
                ? "A new URL is tested before it's saved."
                : "Connect a Postgres database to run SQL and keep backups. We test the connection before saving."}
            </SheetDescription>
          </SheetHeader>
          <SheetBody>
            <div className="flex flex-col gap-1.5">
              <label
                className="text-[13px] font-medium"
                htmlFor={`${ids}-name`}
              >
                Name
              </label>
              <Input
                aria-describedby={`${ids}-name-hint`}
                aria-invalid={nameInvalid}
                autoFocus={!editing}
                className="h-9"
                id={`${ids}-name`}
                maxLength={100}
                onChange={(event) => setName(event.target.value)}
                placeholder="OMS reporting replica"
                value={name}
              />
              <FieldHint id={`${ids}-name-hint`} invalid={nameInvalid}>
                {nameHintOf(trimmedName, taken, tried)}
              </FieldHint>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium" id={`${ids}-env`}>
                Environment
              </span>
              <EnvironmentCards
                labelId={`${ids}-env`}
                onChange={setEnvironment}
                value={environment}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium" htmlFor={`${ids}-url`}>
                Connection URL
              </label>
              <UrlInput
                describedBy={`${ids}-url-hint`}
                editing={editing}
                id={`${ids}-url`}
                invalid={badUrl !== null}
                onChange={changeUrl}
                value={url}
              />
              <FieldHint id={`${ids}-url-hint`} invalid={badUrl !== null}>
                {badUrl ?? "The password is encrypted and never shown again."}
              </FieldHint>
            </div>
            <SslSwitch
              checked={requireSsl}
              onChange={(checked) => {
                setSslTouched(true);
                setRequireSsl(checked);
              }}
            />
            {environment === "PROD" ? <ProductionWarning /> : null}
            <TestPanel test={test} />
            {connection ? (
              <DeleteConnection connection={connection} onDeleted={onDeleted} />
            ) : null}
          </SheetBody>
          <SheetFooter>
            <Button
              aria-busy={test.state === "testing"}
              className="mr-auto h-8"
              disabled={busy}
              onClick={runTest}
              type="button"
              variant="ghost"
            >
              Test connection
            </Button>
            <Button
              className="h-8"
              onClick={() => onOpenChange(false)}
              type="button"
              variant="ghost"
            >
              Cancel
            </Button>
            <Button
              aria-busy={phase === "busy"}
              className="h-8 min-w-[150px]"
              disabled={busy}
              type="submit"
            >
              <SaveLabel
                busyLabel={labels.busy}
                idleLabel={labels.idle}
                phase={phase}
              />
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
