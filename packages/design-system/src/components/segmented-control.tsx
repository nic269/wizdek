"use client";

import {
  type KeyboardEvent,
  type ReactNode,
  useLayoutEffect,
  useRef,
} from "react";
import { cn } from "../lib/cn";

export interface SegmentedOption<Value extends string> {
  /** A count shown after the label. */
  count?: number | string | undefined;
  disabled?: boolean | undefined;
  icon?: ReactNode | undefined;
  label: ReactNode;
  value: Value;
}

/** The sunken track every button tab group sits in. */
export const TAB_TRACK =
  "border-wz-border bg-wz-inset relative inline-grid shrink-0 auto-cols-fr grid-flow-col rounded-[10px] border p-[3px]";

/**
 * On phones a tab group spans the width with equal tabs; when its labels do
 * not fit, it keeps their width and its wrapper scrolls sideways.
 */
export const PHONE_TRACK = "max-sm:grid max-sm:w-full max-sm:min-w-max";

/** The phone scroller around a tab group; elsewhere it adds no box. */
export const TabScroll = ({ children }: { children: ReactNode }) => {
  const scroller = useRef<HTMLDivElement>(null);
  // Keeps the chosen tab in view when the row scrolls (phones).
  useLayoutEffect(() => {
    const box = scroller.current;
    const tab = box?.querySelector<HTMLElement>(
      "[aria-selected=true], [aria-current=page]"
    );
    if (!(box && tab) || box.scrollWidth <= box.clientWidth) {
      return;
    }
    const edge = box.getBoundingClientRect().left;
    const bounds = tab.getBoundingClientRect();
    const left = bounds.left - edge + box.scrollLeft;
    const right = left + bounds.width;
    if (left < box.scrollLeft) {
      box.scrollLeft = left - 16;
    } else if (right > box.scrollLeft + box.clientWidth) {
      box.scrollLeft = right - box.clientWidth + 16;
    }
  });
  return (
    <div
      className="contents max-sm:block max-sm:w-full max-sm:max-w-full max-sm:[scrollbar-width:none] max-sm:self-stretch max-sm:overflow-x-auto"
      ref={scroller}
    >
      {children}
    </div>
  );
};

/** The thumb under the chosen tab; the caller sets its width and offset. */
export const TabThumb = ({
  count,
  index,
}: {
  count: number;
  /** -1 hides the thumb. */
  index: number;
}) => (
  <span
    aria-hidden="true"
    className="wz-thumb bg-wz-thumb absolute top-[3px] bottom-[3px] left-[3px] rounded-[7px] shadow-[inset_0_0_0_1px_var(--wz-thumb-ring)]"
    style={{
      opacity: index < 0 ? 0 : 1,
      transform: `translateX(${Math.max(index, 0) * 100}%)`,
      width: `calc((100% - 6px) / ${Math.max(count, 1)})`,
    }}
  />
);

/** One tab of a button tab group: grey, white and medium once chosen. */
export const TAB_BUTTON =
  "text-wz-fg-4 hover:text-wz-fg focus-visible:ring-wz-accent aria-selected:text-wz-fg aria-[current=page]:text-wz-fg relative inline-flex items-center justify-center gap-1.5 rounded-[7px] border-0 max-xl:h-8 max-xl:px-3 bg-transparent whitespace-nowrap no-underline outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-40 aria-selected:font-medium aria-[current=page]:font-medium [&_svg:not([class*='size-'])]:size-3.5";

const moveFocus = (event: KeyboardEvent<HTMLElement>) => {
  const keys: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };
  const step = keys[event.key];
  if (step === undefined) {
    return;
  }
  const tabs = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(
      "[role=tab]:not(:disabled)"
    )
  );
  const at = tabs.indexOf(document.activeElement as HTMLButtonElement);
  const next = tabs[(at + step + tabs.length) % tabs.length];
  if (next) {
    event.preventDefault();
    next.focus();
    next.click();
  }
};

/**
 * A button tab group: equal tabs in a sunken track, with a thumb that slides
 * to the chosen one. Used for filters and view switches.
 */
export const SegmentedControl = <Value extends string>({
  options,
  value,
  onValueChange,
  className,
  size = "default",
  "aria-label": ariaLabel,
}: {
  options: readonly SegmentedOption<Value>[];
  value: Value;
  onValueChange: (value: Value) => void;
  className?: string | undefined;
  /** `default` tabs are 26px tall, `sm` 22px, `lg` 30px (page filters). */
  size?: "default" | "lg" | "sm";
  "aria-label": string;
}) => {
  const index = options.findIndex((option) => option.value === value);
  return (
    <TabScroll>
      <div
        aria-label={ariaLabel}
        className={cn(TAB_TRACK, PHONE_TRACK, className)}
        onKeyDown={moveFocus}
        role="tablist"
      >
        <TabThumb count={options.length} index={index} />
        {options.map((option, position) => (
          <button
            aria-selected={position === index}
            className={cn(
              TAB_BUTTON,
              {
                default: "h-[26px] px-2.5 text-[13px]",
                lg: "h-[30px] px-3.5 text-[13px]",
                sm: "h-[22px] px-2 text-[12px]",
              }[size]
            )}
            disabled={option.disabled}
            key={option.value}
            onClick={() => onValueChange(option.value)}
            role="tab"
            tabIndex={position === Math.max(index, 0) ? 0 : -1}
            type="button"
          >
            {option.icon}
            {option.label}
            {option.count === undefined ? null : (
              <span className="text-wz-fg-4 text-[12px] font-normal tabular-nums">
                {option.count}
              </span>
            )}
          </button>
        ))}
      </div>
    </TabScroll>
  );
};
