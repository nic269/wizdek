"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, LoaderCircle, X } from "../icons";
import { Button } from "./button";

const states = {
  error: { icon: X, text: "Copy failed" },
  idle: { icon: Copy, text: "Copy" },
  pending: { icon: LoaderCircle, text: "Copying" },
  success: { icon: Check, text: "Copied" },
} as const;

type State = keyof typeof states;

function Layer({
  state,
  leaving,
  iconOnly,
  idleLabel,
}: {
  state: State;
  leaving: boolean;
  iconOnly: boolean;
  idleLabel: string;
}) {
  const { icon: Icon } = states[state];
  const text = state === "idle" ? idleLabel : states[state].text;
  return (
    <span aria-hidden="true" className="wz-copy-layer" data-leaving={leaving}>
      <span className="wz-copy-glyph">
        <Icon
          className={
            state === "pending" ? "motion-safe:animate-spin" : undefined
          }
        />
      </span>
      {iconOnly ? null : (
        <span>
          {Array.from(text, (letter, index) => (
            <span
              className="wz-copy-glyph"
              key={text.slice(0, index + 1)}
              style={{ animationDelay: `${index * 14}ms` }}
            >
              {letter}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}

export function CopyAction({
  label,
  onCopy,
  iconOnly = false,
  disabled = false,
  idleLabel = "Copy",
}: {
  iconOnly?: boolean;
  disabled?: boolean;
  idleLabel?: string;
  label: string;
  onCopy: () => Promise<void>;
}) {
  const [frame, setFrame] = useState<{ current: State; previous?: State }>({
    current: "idle",
  });
  const busy = useRef(false);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timeout.current) {
        clearTimeout(timeout.current);
      }
    };
  }, []);
  const show = (next: State) => {
    if (mounted.current) {
      setFrame(({ current }) => ({ current: next, previous: current }));
    }
  };
  const copy = async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    if (timeout.current) {
      clearTimeout(timeout.current);
    }
    const pending = setTimeout(() => show("pending"), 180);
    try {
      await onCopy();
      show("success");
    } catch {
      show("error");
    } finally {
      clearTimeout(pending);
      busy.current = false;
      if (mounted.current) {
        timeout.current = setTimeout(() => show("idle"), 1800);
      }
    }
  };
  return (
    <Button
      aria-busy={frame.current === "pending"}
      aria-label={label}
      disabled={disabled}
      onClick={copy}
      size={iconOnly ? "icon-sm" : "sm"}
      title={frame.current === "idle" ? label : states[frame.current].text}
      type="button"
      variant={iconOnly ? "ghost" : "outline"}
    >
      <span className="wz-copy-stack" data-animated={Boolean(frame.previous)}>
        {frame.previous && frame.previous !== frame.current ? (
          <Layer
            iconOnly={iconOnly}
            idleLabel={idleLabel}
            key={`out-${frame.previous}`}
            leaving
            state={frame.previous}
          />
        ) : null}
        <Layer
          iconOnly={iconOnly}
          idleLabel={idleLabel}
          key={frame.current}
          leaving={false}
          state={frame.current}
        />
      </span>
      <span className="sr-only" role="status">
        {frame.current === "idle" ? "" : states[frame.current].text}
      </span>
    </Button>
  );
}
