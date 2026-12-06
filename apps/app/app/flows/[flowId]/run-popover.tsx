"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Button,
  cn,
  EnvPill,
  Input,
  LoaderCircle,
  TriangleAlert,
  toast,
} from "@repo/design-system";
import { Checkbox } from "@repo/design-system/components/ui/checkbox";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { plural } from "../../lib/format";
import { useStores } from "../../lib/queries";
import { CategoryChip } from "../node-visuals";

export interface RunInput {
  key: string;
  label: string;
  type: "file" | "text" | "number";
}

const LINE_BREAK = /\r?\n/;

/** Row count and header of a chosen CSV file, read in the browser. */
interface CsvPreview {
  columns: string[];
  file: File;
  rows: number;
}

const previewCsv = async (file: File): Promise<CsvPreview> => {
  const lines = (await file.text())
    .split(LINE_BREAK)
    .filter((line) => line.trim());
  return {
    columns: (lines[0] ?? "")
      .split(",")
      .map((column) => column.trim())
      .filter(Boolean),
    file,
    rows: Math.max(0, lines.length - 1),
  };
};

const FileInputRow = ({
  input,
  onChange,
  preview,
}: {
  input: RunInput;
  onChange: (preview: CsvPreview) => void;
  preview: CsvPreview | undefined;
}) => {
  const fileInput = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium">{input.label}</span>
      <div className="border-wz-border bg-wz-inset flex items-center gap-2.5 rounded-[10px] border border-dashed p-2.5">
        <CategoryChip category="data" nodeType="data.parseCsv" size={28} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium">
            {preview?.file.name ?? "No file chosen"}
          </span>
          <span className="text-wz-fg-4 block truncate text-xs">
            {preview
              ? `${plural(preview.rows, "row")}${preview.columns.length ? ` · columns ${preview.columns.join(", ")}` : ""}`
              : "A CSV file, up to 10 MB."}
          </span>
        </span>
        <Button
          onClick={() => fileInput.current?.click()}
          size="xs"
          type="button"
          variant="secondary"
        >
          {preview ? "Replace" : "Choose file"}
        </Button>
        <input
          accept=".csv,text/csv"
          aria-label={input.label}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              previewCsv(file)
                .then(onChange)
                .catch(() => toast.error("Couldn't read the CSV file"));
            }
          }}
          ref={fileInput}
          tabIndex={-1}
          type="file"
        />
      </div>
    </div>
  );
};

/** The run button's words: how many stores, and whether they are live. */
const runLabel = (count: number, allProduction: boolean) => {
  if (count === 0) {
    return "Pick a store";
  }
  const stores = `${count} ${allProduction ? "production " : ""}${count === 1 ? "store" : "stores"}`;
  return `Run on ${stores}`;
};

/**
 * Starts the saved version once per chosen store, above the editor's dock.
 * When some stores could not start, an error says why and Retry comes back
 * with only those stores chosen.
 */
export function RunPopover({
  flowId,
  flowName,
  initialStoreIds,
  inputs,
  isDirty,
  onClose,
  onRetry,
  organizationId,
  version,
}: {
  flowId: string;
  flowName: string;
  initialStoreIds: string[] | null;
  inputs: RunInput[];
  isDirty: boolean;
  onClose: () => void;
  onRetry: (storeIds: string[]) => void;
  organizationId: string;
  version: number;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const stores = useStores(organizationId);
  const all = stores.data ?? [];
  const connected = all.filter(({ status }) => status === "CONNECTED");
  const [storeIds, setStoreIds] = useState<string[] | null>(initialStoreIds);
  const [values, setValues] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, CsvPreview>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (busy) {
      return;
    }
    const listener = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [busy, onClose]);

  const selectedIds = storeIds ?? connected.slice(0, 1).map(({ id }) => id);
  const selected = connected.filter(({ id }) => selectedIds.includes(id));
  const anyProduction = selected.some(
    ({ environment }) => environment === "PROD"
  );
  const allProduction =
    selected.length > 0 &&
    selected.every(({ environment }) => environment === "PROD");
  const missingInput = inputs.some((input) =>
    input.type === "file" ? !files[input.key] : !values[input.key]
  );

  const collectInputs = async () => {
    const runInputs: Record<string, unknown> = {};
    for (const input of inputs) {
      if (input.type === "file") {
        const preview = files[input.key];
        if (preview) {
          const uploaded = await apiClient.files.upload({
            file: preview.file,
            organizationId,
          });
          runInputs[input.key] = uploaded.data.id;
        }
      } else {
        runInputs[input.key] = values[input.key] ?? "";
      }
    }
    return runInputs;
  };

  const start = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || selected.length === 0 || missingInput) {
      return;
    }
    setBusy(true);
    let runInputs: Record<string, unknown>;
    try {
      runInputs = await collectInputs();
    } catch (cause) {
      setBusy(false);
      toast.error("Couldn't upload the file", {
        description: getApiErrorMessage(cause, "Try again in a moment."),
      });
      return;
    }
    const results = await Promise.allSettled(
      selected.map((store) =>
        apiClient.flows.runs.start({
          flowId,
          inputs: runInputs,
          storeId: store.id,
        })
      )
    );
    setBusy(false);
    onClose();
    const started = results.flatMap((result) =>
      result.status === "fulfilled" ? [result.value.data] : []
    );
    if (started.length > 0) {
      // The sidebar and the runs list show new runs without waiting.
      for (const key of ["org-runs", "flow-runs"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    }
    const failed = selected.flatMap((store, index) => {
      const result = results[index];
      return result?.status === "rejected"
        ? [
            {
              reason: getApiErrorMessage(
                result.reason,
                "Could not start the run."
              ),
              store,
            },
          ]
        : [];
    });
    if (failed.length > 0) {
      toast.error(
        started.length > 0
          ? "Could not start all runs"
          : "Could not start the run",
        {
          action: {
            label: "Retry",
            onClick: () => onRetry(failed.map(({ store }) => store.id)),
          },
          description: `Started ${started.length} of ${selected.length}. ${failed
            .map(({ reason, store }) => `${store.name}: ${reason}`)
            .join(" ")}`,
        }
      );
      return;
    }
    const only = started.length === 1 ? started[0] : undefined;
    toast.success(`Started ${plural(started.length, "run")}`, {
      action: {
        label: only ? "Open run" : "Open runs",
        onClick: () =>
          router.push(
            only ? `/flows/${flowId}/runs/${only.id}` : `/flows/${flowId}/runs`
          ),
      },
      description: "They run in the background. Follow each step in Runs.",
    });
  };

  return (
    <form
      aria-labelledby="run-title"
      className="wz-up bg-wz-raised border-wz-border absolute inset-x-0 bottom-[84px] z-32 mx-auto flex max-h-[calc(100%-110px)] w-[400px] flex-col gap-3.5 overflow-y-auto rounded-[14px] border p-4 shadow-[0_24px_60px_-16px_color-mix(in_srgb,var(--wz-shadow)_70%,transparent)]"
      onSubmit={start}
      role="dialog"
    >
      <div className="flex flex-col gap-1">
        <span className="font-semibold" id="run-title">
          Run {flowName}
        </span>
        <span className="text-wz-fg-3 text-[13px]">
          Runs the saved version v{version} once against each store you pick.
        </span>
      </div>
      {isDirty ? (
        <div className="text-wz-amber-3 flex gap-2 rounded-[10px] border border-[color-mix(in_srgb,var(--wz-amber)_25%,transparent)] bg-[color-mix(in_srgb,var(--wz-amber)_8%,transparent)] px-3 py-2.5 text-[13px]">
          <TriangleAlert className="mt-0.5 size-[15px] flex-none" />
          <span>
            You have unsaved changes. The run uses v{version}, the last saved
            version.
          </span>
        </div>
      ) : null}
      <fieldset
        aria-label="Store to run against"
        className="flex flex-col"
        disabled={busy}
      >
        <div className="flex items-center justify-between px-0.5 pb-1.5">
          <span className="text-[13px] font-medium">Stores</span>
          {connected.length > 1 ? (
            <Button
              className="text-[12.5px]"
              onClick={() => setStoreIds(connected.map(({ id }) => id))}
              type="button"
              variant="link"
            >
              Select all connected
            </Button>
          ) : null}
        </div>
        {stores.isPending ? (
          <p className="text-wz-fg-4 px-2.5 py-2 text-[13px]">
            Loading stores…
          </p>
        ) : null}
        {stores.isSuccess && all.length === 0 ? (
          <p className="text-wz-fg-4 px-2.5 py-2 text-[13px]">
            No store is connected yet.
          </p>
        ) : null}
        {all.map((store) => {
          const down = store.status !== "CONNECTED";
          return (
            <label
              className={cn(
                "flex items-center gap-2.5 rounded-[8px] px-2.5 py-2",
                down ? "opacity-50" : "hover:bg-wz-active cursor-pointer"
              )}
              htmlFor={`run-on-${store.id}`}
              key={store.id}
            >
              <Checkbox
                aria-label={`Run on ${store.name}`}
                checked={!down && selectedIds.includes(store.id)}
                disabled={down}
                id={`run-on-${store.id}`}
                onCheckedChange={(checked) =>
                  setStoreIds(
                    checked
                      ? [...selectedIds, store.id]
                      : selectedIds.filter((id) => id !== store.id)
                  )
                }
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{store.name}</span>
                <span className="text-wz-fg-4 text-xs">
                  {down ? "Needs a reconnect" : "Connected"}
                </span>
              </span>
              <EnvPill environment={store.environment} short />
            </label>
          );
        })}
      </fieldset>
      {inputs.map((input) =>
        input.type === "file" ? (
          <FileInputRow
            input={input}
            key={input.key}
            onChange={(preview) =>
              setFiles((current) => ({ ...current, [input.key]: preview }))
            }
            preview={files[input.key]}
          />
        ) : (
          <label className="flex flex-col gap-1.5" key={input.key}>
            <span className="text-[13px] font-medium">{input.label}</span>
            <Input
              disabled={busy}
              onChange={(event) =>
                setValues((current) => ({
                  ...current,
                  [input.key]: event.target.value,
                }))
              }
              required
              type={input.type === "number" ? "number" : "text"}
              value={values[input.key] ?? ""}
            />
          </label>
        )
      )}
      <div className="flex justify-end gap-2">
        <Button disabled={busy} onClick={onClose} type="button" variant="ghost">
          Cancel
        </Button>
        <Button
          aria-busy={busy}
          className="min-w-[150px]"
          disabled={busy || selected.length === 0 || missingInput}
          type="submit"
          variant={anyProduction ? "danger" : "default"}
        >
          {busy ? (
            <span className="wz-swap inline-flex items-center gap-1.5">
              <LoaderCircle className="animate-spin" />
              Starting…
            </span>
          ) : (
            <span className="wz-swap">
              {runLabel(selected.length, allProduction)}
            </span>
          )}
        </Button>
      </div>
    </form>
  );
}
