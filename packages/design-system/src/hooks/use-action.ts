"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "../lib/toast";

export type ActionPhase = "done" | "failed" | "idle" | "pending" | "progress";

export interface ActionFailure {
  description?: string | undefined;
  title: string;
}

export interface ActionState {
  /** True from the click until the control is back to idle. */
  busy: boolean;
  /** 0–100 while the phase is `progress`. */
  pct: number;
  phase: ActionPhase;
  trigger: () => Promise<void>;
}

/** Pending shows only after this delay… */
const PENDING_DELAY_MS = 150;
/** …and, once shown, stays at least this long, so it never flickers. */
const PENDING_MIN_MS = 400;
/** How long a failed control keeps its red ring. */
const FAILED_HOLD_MS = 1000;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, Math.max(ms, 0));
  });

const describeCause = (cause: unknown): ActionFailure => ({
  description: cause instanceof Error ? cause.message : undefined,
  title: "Something went wrong",
});

/**
 * The states of one action control, as on the Actions board: a delayed
 * pending, live progress, a quiet success held on the control, and a failure
 * that resets the control and raises a toast with Retry.
 */
export const useAction = <T>({
  failure = describeCause,
  holdMs = 1500,
  onDone,
  run,
}: {
  /** What the failure toast says. */
  failure?: (cause: unknown) => ActionFailure;
  /** How long the control shows its success. */
  holdMs?: number;
  onDone?: (value: T) => void;
  /** The work; call `report` with 0–100 when progress is known. */
  run: (report: (pct: number) => void) => Promise<T>;
}): ActionState => {
  const [state, setState] = useState<{ pct: number; phase: ActionPhase }>({
    pct: 0,
    phase: "idle",
  });
  const latest = useRef({ failure, holdMs, onDone, run });
  latest.current = { failure, holdMs, onDone, run };
  const busy = useRef(false);
  const mounted = useRef(true);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const triggerRef = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (hold.current) {
        clearTimeout(hold.current);
      }
    };
  }, []);

  const show = useCallback((phase: ActionPhase, pct = 0) => {
    if (mounted.current) {
      setState({ pct, phase });
    }
  }, []);

  const settle = useCallback(
    (phase: ActionPhase, ms: number) => {
      show(phase, phase === "done" ? 100 : 0);
      hold.current = setTimeout(() => {
        busy.current = false;
        show("idle");
      }, ms);
    },
    [show]
  );

  const trigger = useCallback(async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    if (hold.current) {
      clearTimeout(hold.current);
    }
    let shownAt: number | null = null;
    const pending = setTimeout(() => {
      shownAt = Date.now();
      show("pending");
    }, PENDING_DELAY_MS);
    const report = (pct: number) => {
      clearTimeout(pending);
      shownAt ??= Date.now();
      show("progress", Math.round(Math.min(100, Math.max(0, pct))));
    };
    const waitForPending = () =>
      shownAt === null
        ? Promise.resolve()
        : sleep(PENDING_MIN_MS - (Date.now() - shownAt));
    try {
      const value = await latest.current.run(report);
      clearTimeout(pending);
      await waitForPending();
      settle("done", latest.current.holdMs);
      latest.current.onDone?.(value);
    } catch (cause) {
      clearTimeout(pending);
      await waitForPending();
      settle("failed", FAILED_HOLD_MS);
      busy.current = false;
      const { description, title } = latest.current.failure(cause);
      toast.error(title, {
        action: { label: "Retry", onClick: () => triggerRef.current() },
        description,
      });
    }
  }, [settle, show]);
  triggerRef.current = trigger;

  return {
    busy: state.phase !== "idle" && state.phase !== "failed",
    pct: state.pct,
    phase: state.phase,
    trigger,
  };
};
