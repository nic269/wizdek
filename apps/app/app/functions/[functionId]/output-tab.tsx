"use client";

import { CopyAction, cn, ErrorAlert } from "@repo/design-system";
import { Fragment, useEffect, useRef } from "react";
import { formatDateTime } from "../../lib/format";
import { actionLabel } from "./action-form";
import { type LogLine, logLines } from "./log-lines";
import { RUN_STATUS, TRIGGER_LABELS } from "./run-status";
import type { CodeFunction } from "./use-function-editor";
import type { FunctionRunState } from "./use-function-run";

/** "850 ms", "12.4 s" or "3 m 05 s". */
export const formatRunDuration = (ms: number | null) => {
  if (ms === null) {
    return "—";
  }
  if (ms < 1000) {
    return `${ms} ms`;
  }
  if (ms < 60_000) {
    return `${(ms / 1000).toFixed(1)} s`;
  }
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)} m ${String(seconds % 60).padStart(2, "0")} s`;
};

const Metric = ({
  label,
  tone,
  value,
}: {
  label: string;
  tone?: string | undefined;
  value: string;
}) => (
  <div className="bg-wz-panel flex flex-col gap-0.5 px-3 py-2.5">
    <dt className="text-wz-fg-4 text-[12px]">{label}</dt>
    <dd className={cn("m-0 font-mono text-[15px] tabular-nums", tone)}>
      {value}
    </dd>
  </div>
);

const exitTone = (code: number | null) => {
  if (code === null) {
    return "text-wz-fg-4";
  }
  if (code === 0) {
    return "text-wz-green-2";
  }
  return code === 130 ? "text-wz-amber-2" : "text-wz-red-2";
};

const LogLines = ({ lines }: { lines: LogLine[] }) => (
  <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
    {lines.map((line, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: output only grows, so a line keeps its index
      <Fragment key={index}>
        <span
          className="text-wz-dim text-right tabular-nums select-none"
          title={line.time === null ? undefined : formatLogTime(line.time)}
        >
          {line.elapsed}
        </span>
        <span className="break-words whitespace-pre-wrap">{line.text}</span>
      </Fragment>
    ))}
  </div>
);

const formatLogTime = (time: number) =>
  new Date(time).toLocaleTimeString(undefined, {
    fractionalSecondDigits: 3,
    hour: "2-digit",
    hour12: false,
    minute: "2-digit",
    second: "2-digit",
  });

const SUBHEAD = "text-wz-fg-4 px-4 pt-4 pb-1.5 text-[12px]";
const CODE_BOX =
  "bg-wz-bg border-wz-line-1 mx-4 rounded-[10px] border px-3 py-2.5 font-mono text-[12px] leading-[1.7] break-words whitespace-pre-wrap";

/** The followed run: its state, numbers, output and return value. */
export function OutputTab({
  fn,
  state,
}: {
  fn: CodeFunction;
  state: FunctionRunState;
}) {
  const { lineTimes, output, run } = state;
  const outputRef = useRef<HTMLDivElement>(null);

  // Stay at the bottom while new output arrives.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrolls when output grows
  useEffect(() => {
    const element = outputRef.current;
    if (element) {
      element.scrollTop = element.scrollHeight;
    }
  }, [output]);

  if (!run) {
    return (
      <div className="text-wz-fg-4 grid flex-1 place-items-center p-6 text-center">
        {state.runId
          ? "Loading the run…"
          : "Run the function to see its output here."}
      </div>
    );
  }

  const status = RUN_STATUS[run.status];
  const resultText =
    run.result === undefined || run.result === null
      ? null
      : JSON.stringify(run.result, null, 2);

  return (
    <div className="flex flex-col pb-5">
      <div className="flex items-center gap-2 px-4 pt-3.5 pb-3 text-[13px]">
        <span className={cn("size-[7px] rounded-full", status.dot)} />
        <span className="font-medium">
          {run.cancelRequestedAt && state.isActive ? "Stopping" : status.label}
        </span>
        <span className="text-wz-fg-4 min-w-0 truncate">
          · Run #{run.number} · {actionLabel(fn, run.actionKey)} ·{" "}
          {TRIGGER_LABELS[run.trigger]}
        </span>
      </div>
      <dl className="bg-wz-line-2 border-wz-line-2 mx-4 my-0 grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border">
        <Metric
          label="Exit code"
          tone={exitTone(run.exitCode)}
          value={run.exitCode === null ? "—" : String(run.exitCode)}
        />
        <Metric label="Duration" value={formatRunDuration(run.durationMs)} />
        <Metric label="Shopify calls" value={String(run.shopifyCallCount)} />
        <Metric label="Database calls" value={String(run.dbCallCount)} />
      </dl>
      <span className="text-wz-fg-4 px-4 pt-2 text-[12px]">
        Started {formatDateTime(run.createdAt)}
      </span>
      {state.error ? (
        <ErrorAlert className="mx-4 mt-3" message={state.error} />
      ) : null}
      {run.error ? (
        <>
          <div className={SUBHEAD}>Error</div>
          <pre className={cn(CODE_BOX, "text-wz-red-2 my-0")}>{run.error}</pre>
        </>
      ) : null}
      <div className={SUBHEAD}>Logs</div>
      <div
        aria-live="polite"
        className={cn(
          CODE_BOX,
          "text-wz-fg-2 my-0 max-h-[320px] min-h-16 overflow-auto"
        )}
        data-testid="run-output"
        ref={outputRef}
        role="log"
      >
        {output && lineTimes.length > 0 ? (
          <LogLines lines={logLines(output, lineTimes, run.startedAt)} />
        ) : null}
        {output && lineTimes.length === 0 ? output : null}
        {output ? null : (
          <span className={cn("text-wz-fg-4", state.isActive && "wz-pulse")}>
            {state.isActive ? "Waiting for output…" : "No output."}
          </span>
        )}
      </div>
      {run.outputTruncated ? (
        <p className="text-wz-fg-4 mx-4 mt-1.5 mb-0 text-[12px]">
          The output was cut off at the size limit; the rest was not kept.
        </p>
      ) : null}
      {resultText === null ? null : (
        <>
          <div className="text-wz-fg-4 flex items-center justify-between pt-4 pr-3 pb-1.5 pl-4 text-[12px]">
            Return value
            <CopyAction
              iconOnly
              label="Copy return value"
              onCopy={() => navigator.clipboard.writeText(resultText)}
            />
          </div>
          <pre
            className={cn(
              CODE_BOX,
              "text-wz-fg-2 my-0 max-h-[240px] overflow-auto"
            )}
            data-testid="run-result"
          >
            {resultText}
          </pre>
        </>
      )}
    </div>
  );
}
