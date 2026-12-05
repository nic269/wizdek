"use client";

import { type KeyboardEvent, type PointerEvent, useRef } from "react";
import { FILE_TREE_WIDTH } from "./use-workbench-layout";

const KEY_STEP = 16;

/** Drag or use the arrow keys to change the file tree's width. */
export function FileTreeResizer({
  onResize,
  width,
}: {
  onResize: (width: number) => void;
  width: number;
}) {
  const drag = useRef<{ startWidth: number; startX: number } | null>(null);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startWidth: width, startX: event.clientX };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current) {
      onResize(drag.current.startWidth + event.clientX - drag.current.startX);
    }
  };
  const stop = (event: PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const change: Record<string, number> = {
      ArrowLeft: width - KEY_STEP,
      ArrowRight: width + KEY_STEP,
      End: FILE_TREE_WIDTH.max,
      Home: FILE_TREE_WIDTH.min,
    };
    const next = change[event.key];
    if (next !== undefined) {
      event.preventDefault();
      onResize(next);
    }
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: a focusable splitter has no native element
    <div
      aria-label="Resize file tree"
      aria-orientation="vertical"
      aria-valuemax={FILE_TREE_WIDTH.max}
      aria-valuemin={FILE_TREE_WIDTH.min}
      aria-valuenow={width}
      className="hover:bg-ring/40 focus-visible:bg-ring/60 active:bg-ring/60 absolute inset-y-0 -right-[3px] z-10 w-1.5 cursor-col-resize touch-none outline-none"
      onDoubleClick={() => onResize(FILE_TREE_WIDTH.default)}
      onKeyDown={onKeyDown}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onPointerCancel={stop}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      role="separator"
      tabIndex={0}
    />
  );
}
