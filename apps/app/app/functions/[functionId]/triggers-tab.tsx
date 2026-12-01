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
import { HTTP_TRIGGER, SCHEDULE_LIMITS } from "@repo/functions/definition";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { Checkbox, Field } from "../../lib/form-parts";
import { JsonField, SchemaForm } from "../../lib/schema-form";
import { paramsToSend } from "./action-form";
import type { CodeFunction } from "./use-function-editor";

type Params = Record<string, unknown>;
type HttpTrigger = CodeFunction["httpTrigger"];
type Schedule = Awaited<
  ReturnType<typeof apiClient.functionSchedules.list>
>["data"][number];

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
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">HTTP trigger</h3>
      {state.enabled ? (
        <>
          <p className="text-muted-foreground text-sm">
            On. POST JSON parameters to this URL with the token. The call waits
            up to 90 seconds for the result, then answers with the run id.
          </p>
          <div className="flex items-center gap-2">
            <code
              className="min-w-0 flex-1 truncate font-mono text-xs"
              data-testid="http-url"
            >
              {HTTP_TRIGGER.pathPrefix}/{fn.id}
            </code>
            <CopyAction
              iconOnly
              label="Copy the trigger URL"
              onCopy={() => navigator.clipboard.writeText(triggerUrlOf(fn.id))}
            />
          </div>
          <p className="text-muted-foreground text-xs">
            Token ending in{" "}
            <code className="font-mono">…{state.tokenHint}</code>
          </p>
          {canManage ? (
            <div className="flex gap-2">
              <Button
                disabled={isWorking}
                onClick={() => act("rotate")}
                size="sm"
                type="button"
                variant="outline"
              >
                New token
              </Button>
              <Button
                disabled={isWorking}
                onClick={() => act("disable")}
                size="sm"
                type="button"
                variant="outline"
              >
                Turn off
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            Off. Turn it on to call this function from outside Wizdek with its
            own token.
          </p>
          {canManage ? (
            <Button
              disabled={isWorking || !hasMain(fn)}
              onClick={() => act("enable")}
              size="sm"
              type="button"
            >
              Turn on
            </Button>
          ) : null}
        </>
      )}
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
  onCreated,
}: {
  fn: CodeFunction;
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
    <form
      className="border-border space-y-3 rounded-md border p-3"
      onSubmit={submit}
    >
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
      <Button disabled={isSaving || !cron.trim()} size="sm" type="submit">
        {isSaving ? "Adding…" : "Add schedule"}
      </Button>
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
    <li
      className="flex items-start justify-between gap-2 px-3 py-2"
      data-testid="schedule"
    >
      <div className="min-w-0 space-y-1">
        <p className="font-mono text-sm">{schedule.cron}</p>
        <p className="text-muted-foreground text-xs">
          {schedule.timezone}
          {params ? ` · ${params}` : ""}
        </p>
        <Checkbox
          checked={schedule.enabled}
          disabled={
            !canManage || isWorking || !(allowEnable || schedule.enabled)
          }
          label="Enabled"
          onChange={(enabled) =>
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
        />
      </div>
      {canManage ? (
        <Button
          aria-label={`Delete schedule ${schedule.cron}`}
          disabled={isWorking}
          onClick={() =>
            change(
              () =>
                apiClient.functionSchedules.delete({ scheduleId: schedule.id }),
              {
                error: "Could not delete the schedule",
                loading: "Deleting schedule…",
                success: "Schedule deleted",
              }
            )
          }
          size="sm"
          type="button"
          variant="ghost"
        >
          <Trash2 className="size-3.5" />
        </Button>
      ) : null}
    </li>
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
    <section className="border-border space-y-2 border-t pt-4">
      <h3 className="text-sm font-semibold">Schedules</h3>
      <p className="text-muted-foreground text-sm">
        Each schedule starts a run with its own parameters, at most once a
        minute.
      </p>
      {schedules.error ? (
        <ErrorAlert
          message={getApiErrorMessage(
            schedules.error,
            "Could not load the schedules."
          )}
          title="Not loaded."
        />
      ) : null}
      {count > 0 ? (
        <ul className="divide-border border-border divide-y rounded-md border">
          {schedules.data?.map((schedule) => (
            <ScheduleRow
              allowEnable={hasMain(fn)}
              canManage={canManage}
              key={schedule.id}
              onChanged={refresh}
              schedule={schedule}
            />
          ))}
        </ul>
      ) : null}
      {schedules.data && count === 0 ? (
        <p className="text-muted-foreground text-sm">No schedules yet.</p>
      ) : null}
      {canManage && isAdding && hasMain(fn) ? (
        <ScheduleForm
          fn={fn}
          onCreated={async () => {
            setIsAdding(false);
            await refresh();
          }}
        />
      ) : null}
      {canManage && !isAdding && count < SCHEDULE_LIMITS.perFunction ? (
        <Button
          disabled={!hasMain(fn)}
          onClick={() => setIsAdding(true)}
          size="sm"
          type="button"
          variant="outline"
        >
          <Plus className="size-3" />
          Add schedule
        </Button>
      ) : null}
    </section>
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
    <div className="space-y-4 p-4">
      {!hasMain(fn) && (
        <p className="text-muted-foreground text-sm">
          Add a main entry point to run this function over HTTP or on a
          schedule.
        </p>
      )}
      <HttpTriggerSection canManage={canManage} fn={fn} />
      <SchedulesSection canManage={canManage} fn={fn} />
    </div>
  );
}
