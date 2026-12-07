"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Button,
  CopyAction,
  ErrorAlert,
  Input,
  notifyAction,
  Plus,
  Trash2,
} from "@repo/design-system";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/design-system/components/ui/dialog";
import { Switch } from "@repo/design-system/components/ui/switch";
import { HTTP_TRIGGER, SCHEDULE_LIMITS } from "@repo/functions/definition";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { Field } from "../../lib/form-parts";
import { JsonField, SchemaForm } from "../../lib/schema-form";
import { paramsToSend } from "./action-form";
import type { CodeFunction } from "./use-function-editor";

type Params = Record<string, unknown>;
type HttpTrigger = CodeFunction["httpTrigger"];
type Schedule = Awaited<
  ReturnType<typeof apiClient.functionSchedules.list>
>["data"][number];

const CARD = "border-wz-fill flex flex-col gap-3 rounded-[12px] border p-3.5";

/** A trigger card's title, note and on/off switch. */
const CardHead = ({
  checked,
  disabled,
  label,
  note,
  onCheckedChange,
  title,
}: {
  checked: boolean;
  disabled: boolean;
  label: string;
  note: string;
  onCheckedChange: (checked: boolean) => void;
  title: string;
}) => (
  <div className="flex items-center gap-3">
    <span className="flex flex-1 flex-col gap-0.5">
      <span className="font-medium">{title}</span>
      <span className="text-wz-fg-3 text-[13px]">{note}</span>
    </span>
    <Switch
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onCheckedChange={onCheckedChange}
    />
  </div>
);

const hasMain = (fn: CodeFunction) =>
  fn.paramsSchema !== null || fn.actions.length === 0;

const schedulesKey = (functionId: string) =>
  ["function-schedules", functionId] as const;

const triggerUrlOf = (functionId: string) =>
  `${window.location.origin}${HTTP_TRIGGER.pathPrefix}/${functionId}`;

const curlOf = (functionId: string, token: string) =>
  [
    `curl -X POST '${triggerUrlOf(functionId)}' \\`,
    `  -H '${HTTP_TRIGGER.header}: ${token}' \\`,
    "  -H 'content-type: application/json' \\",
    "  -d '{}'",
  ].join("\n");

/** Shows a new token once, with a ready-to-paste curl call. */
const TokenDialog = ({
  functionId,
  onClose,
  token,
}: {
  functionId: string;
  onClose: () => void;
  token: string | null;
}) => (
  <Dialog
    onOpenChange={(open) => (open ? null : onClose())}
    open={token !== null}
  >
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Copy the token now</DialogTitle>
        <DialogDescription>
          It is shown only this once. Callers send it in the{" "}
          <code className="font-mono">{HTTP_TRIGGER.header}</code> header.
        </DialogDescription>
      </DialogHeader>
      {token ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <code
              className="border-border bg-sunken min-w-0 flex-1 truncate rounded-md border px-2 py-1.5 font-mono text-xs"
              data-testid="http-token"
            >
              {token}
            </code>
            <CopyAction
              label="Copy token"
              onCopy={() => navigator.clipboard.writeText(token)}
            />
          </div>
          <pre className="border-border bg-sunken overflow-x-auto rounded-md border p-2 font-mono text-xs leading-[1.45]">
            {curlOf(functionId, token)}
          </pre>
          <CopyAction
            label="Copy curl command"
            onCopy={() =>
              navigator.clipboard.writeText(curlOf(functionId, token))
            }
          />
        </div>
      ) : null}
      <DialogFooter>
        <Button onClick={onClose} type="button">
          Done
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

const HttpTriggerSection = ({
  canManage,
  fn,
}: {
  canManage: boolean;
  fn: CodeFunction;
}) => {
  const [state, setState] = useState<HttpTrigger>(fn.httpTrigger);
  const [token, setToken] = useState<string | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  useEffect(() => setState(fn.httpTrigger), [fn.httpTrigger]);

  const act = async (action: "enable" | "rotate" | "disable") => {
    setIsWorking(true);
    try {
      const input = { functionId: fn.id };
      if (action === "disable") {
        const { data } = await notifyAction(
          apiClient.functions.disableHttpTrigger(input),
          {
            error: "Could not disable the HTTP trigger",
            loading: "Disabling HTTP trigger…",
            success: "HTTP trigger turned off",
          }
        );
        setState(data);
      } else {
        const { data } = await notifyAction(
          action === "enable"
            ? apiClient.functions.enableHttpTrigger(input)
            : apiClient.functions.rotateHttpToken(input),
          {
            error: "Could not change the HTTP trigger",
            loading:
              action === "enable"
                ? "Enabling HTTP trigger…"
                : "Rotating trigger token…",
            success:
              action === "enable"
                ? "HTTP trigger enabled"
                : "Trigger token rotated",
          }
        );
        setState(data.httpTrigger);
        setToken(data.token);
      }
    } catch {
      // The action toast reports the error.
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <section className={CARD}>
      <CardHead
        checked={state.enabled}
        disabled={!canManage || isWorking || !(state.enabled || hasMain(fn))}
        label="HTTP trigger"
        note={
          state.enabled
            ? "POST JSON parameters with the token. The call waits up to 90 seconds for the result, then answers with the run id."
            : "Run this function with a POST request from outside Wizdek."
        }
        onCheckedChange={(on) => act(on ? "enable" : "disable")}
        title="HTTP trigger"
      />
      {state.enabled ? (
        <>
          <div className="bg-wz-panel border-wz-border flex h-9 items-center gap-1.5 rounded-[8px] border pr-1 pl-2.5">
            <code
              className="text-wz-fg-3 min-w-0 flex-1 truncate font-mono text-[12px]"
              data-testid="http-url"
            >
              POST {HTTP_TRIGGER.pathPrefix}/{fn.id}
            </code>
            <CopyAction
              iconOnly
              label="Copy the trigger URL"
              onCopy={() => navigator.clipboard.writeText(triggerUrlOf(fn.id))}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-wz-fg-4 flex-1 text-[12px]">
              Token ending in{" "}
              <code className="font-mono">…{state.tokenHint}</code>
            </span>
            {canManage ? (
              <Button
                className="h-7 px-2.5 text-[12.5px]"
                disabled={isWorking}
                onClick={() => act("rotate")}
                variant="secondary"
              >
                New token
              </Button>
            ) : null}
          </div>
        </>
      ) : null}
      <TokenDialog
        functionId={fn.id}
        onClose={() => setToken(null)}
        token={token}
      />
    </section>
  );
};

const localTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};

const ScheduleForm = ({
  fn,
  onCancel,
  onCreated,
}: {
  fn: CodeFunction;
  onCancel: () => void;
  onCreated: () => Promise<unknown>;
}) => {
  const [cron, setCron] = useState("0 * * * *");
  const [timezone, setTimezone] = useState(localTimeZone);
  const [values, setValues] = useState<Params>({});
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const schema = fn.paramsSchema;
  const hasFields = schema && Object.keys(schema.properties).length > 0;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsSaving(true);
    try {
      await notifyAction(
        apiClient.functionSchedules.create({
          cron,
          enabled: true,
          functionId: fn.id,
          params: paramsToSend(schema, values),
          timezone,
        }),
        {
          error: "Could not add the schedule",
          loading: "Adding schedule…",
          success: "Schedule added",
        }
      );
      await onCreated();
    } catch (cause) {
      setError(getApiErrorMessage(cause, "Could not add the schedule."));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form className={`${CARD} wz-up`} onSubmit={submit}>
      <span className="font-medium">New schedule</span>
      <div className="grid grid-cols-2 gap-3">
        <Field hint="Minute hour day month weekday." label="Cron">
          <Input
            aria-label="Cron"
            className="font-mono"
            onChange={(event) => setCron(event.target.value)}
            value={cron}
          />
        </Field>
        <Field label="Time zone">
          <Input
            aria-label="Time zone"
            onChange={(event) => setTimezone(event.target.value)}
            value={timezone}
          />
        </Field>
      </div>
      {schema && hasFields ? (
        <SchemaForm
          disabled={false}
          onChange={setValues}
          schema={schema}
          values={values}
        />
      ) : null}
      {schema ? null : (
        <JsonField
          disabled={false}
          label="Parameters as JSON"
          onChange={(value) =>
            setValues(
              value && typeof value === "object" && !Array.isArray(value)
                ? (value as Params)
                : {}
            )
          }
          rows={4}
          value={values}
        />
      )}
      {error ? <ErrorAlert message={error} title="Not added." /> : null}
      <div className="flex justify-end gap-2">
        <Button
          className="h-8"
          onClick={onCancel}
          type="button"
          variant="ghost"
        >
          Cancel
        </Button>
        <Button
          aria-busy={isSaving}
          className="h-8"
          disabled={isSaving || !cron.trim()}
          type="submit"
        >
          {isSaving ? "Adding…" : "Add schedule"}
        </Button>
      </div>
    </form>
  );
};

const ScheduleRow = ({
  canManage,
  onChanged,
  schedule,
  allowEnable,
}: {
  canManage: boolean;
  onChanged: () => Promise<unknown>;
  schedule: Schedule;
  allowEnable: boolean;
}) => {
  const [isWorking, setIsWorking] = useState(false);
  const change = async (
    work: () => Promise<unknown>,
    messages: { loading: string; success: string; error: string }
  ) => {
    setIsWorking(true);
    try {
      await notifyAction(work(), messages);
      await onChanged();
    } catch {
      // The action toast reports the error.
    } finally {
      setIsWorking(false);
    }
  };
  const params = Object.keys(schedule.params).length
    ? JSON.stringify(schedule.params)
    : null;
  return (
    <section className={CARD} data-testid="schedule">
      <CardHead
        checked={schedule.enabled}
        disabled={!canManage || isWorking || !(allowEnable || schedule.enabled)}
        label={`Schedule ${schedule.cron}`}
        note={params ? `Runs with ${params}.` : "Runs with no parameters."}
        onCheckedChange={(enabled) =>
          change(
            () =>
              apiClient.functionSchedules.update({
                enabled,
                scheduleId: schedule.id,
              }),
            {
              error: "Could not change the schedule",
              loading: "Updating schedule…",
              success: enabled ? "Schedule enabled" : "Schedule paused",
            }
          )
        }
        title="Schedule"
      />
      <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
        <span className="flex flex-col gap-1.5">
          <span className="text-wz-fg-3 text-[13px]">Cron</span>
          <span className="bg-wz-panel border-wz-border flex h-[34px] items-center rounded-[8px] border px-2.5 font-mono text-[13px]">
            {schedule.cron}
          </span>
        </span>
        <span className="flex flex-col gap-1.5">
          <span className="text-wz-fg-3 text-[13px]">Time zone</span>
          <span className="bg-wz-panel border-wz-border flex h-[34px] items-center truncate rounded-[8px] border px-2.5 text-[13px]">
            {schedule.timezone}
          </span>
        </span>
        {canManage ? (
          <Button
            aria-label={`Delete schedule ${schedule.cron}`}
            className="text-wz-red-3 size-[34px] p-0"
            disabled={isWorking}
            onClick={() =>
              change(
                () =>
                  apiClient.functionSchedules.delete({
                    scheduleId: schedule.id,
                  }),
                {
                  error: "Could not delete the schedule",
                  loading: "Deleting schedule…",
                  success: "Schedule deleted",
                }
              )
            }
            variant="ghost"
          >
            <Trash2 aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      <span className="text-wz-fg-4 text-[12px]">
        Minute hour day month weekday.
      </span>
    </section>
  );
};

const SchedulesSection = ({
  canManage,
  fn,
}: {
  canManage: boolean;
  fn: CodeFunction;
}) => {
  const queryClient = useQueryClient();
  const schedules = useQuery({
    queryFn: async () =>
      (await apiClient.functionSchedules.list({ functionId: fn.id })).data,
    queryKey: schedulesKey(fn.id),
  });
  const [isAdding, setIsAdding] = useState(false);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: schedulesKey(fn.id) });
  const count = schedules.data?.length ?? 0;

  return (
    <>
      {schedules.error ? (
        <ErrorAlert
          message={getApiErrorMessage(
            schedules.error,
            "Could not load the schedules."
          )}
          title="Not loaded."
        />
      ) : null}
      {schedules.data?.map((schedule) => (
        <ScheduleRow
          allowEnable={hasMain(fn)}
          canManage={canManage}
          key={schedule.id}
          onChanged={refresh}
          schedule={schedule}
        />
      ))}
      {canManage && isAdding && hasMain(fn) ? (
        <ScheduleForm
          fn={fn}
          onCancel={() => setIsAdding(false)}
          onCreated={async () => {
            setIsAdding(false);
            await refresh();
          }}
        />
      ) : null}
      {canManage && !isAdding && count < SCHEDULE_LIMITS.perFunction ? (
        <Button
          className="h-8 self-start"
          disabled={!hasMain(fn)}
          onClick={() => setIsAdding(true)}
          variant="secondary"
        >
          <Plus aria-hidden="true" />
          Add schedule
        </Button>
      ) : null}
      {schedules.data && count === 0 && !(canManage && isAdding) ? (
        <p className="text-wz-fg-4 m-0 text-[12.5px]">
          A schedule starts a run with its own parameters, at most once a
          minute.
        </p>
      ) : null}
    </>
  );
};

/** How the function starts besides the Run button: HTTP and schedules. */
export function TriggersTab({
  canManage,
  fn,
}: {
  canManage: boolean;
  fn: CodeFunction;
}) {
  return (
    <>
      {hasMain(fn) ? null : (
        <p className="text-wz-fg-4 m-0 text-[13px]">
          Add a main entry point to run this function over HTTP or on a
          schedule.
        </p>
      )}
      <HttpTriggerSection canManage={canManage} fn={fn} />
      <SchedulesSection canManage={canManage} fn={fn} />
    </>
  );
}
