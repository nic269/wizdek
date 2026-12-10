import type { ComponentType, ReactNode } from "react";
import { cn } from "../lib/cn";
import {
  PHONE_TRACK,
  TAB_BUTTON,
  TAB_TRACK,
  TabScroll,
  TabThumb,
} from "./segmented-control";

export interface NavTab {
  count?: number | string | undefined;
  current: boolean;
  /** A link target; without it the tab is a button that calls `onSelect`. */
  href?: string | undefined;
  key: string;
  label: ReactNode;
  onSelect?: (() => void) | undefined;
}

type TabLink = ComponentType<{
  "aria-current"?: "page" | undefined;
  children: ReactNode;
  className?: string;
  href: string;
}>;

const TAB = cn(TAB_BUTTON, "h-[30px] px-3.5 text-[13px]");

/**
 * Navigation between sibling views (sections of a tool, sub-pages of a
 * page), as a button tab group whose thumb sits on the current view. Each
 * tab is a link, or a button when the caller guards navigation.
 */
export const NavTabs = ({
  "aria-label": ariaLabel,
  className,
  linkComponent: Link,
  tabs,
}: {
  "aria-label": string;
  className?: string | undefined;
  linkComponent?: TabLink | undefined;
  tabs: readonly NavTab[];
  /** Kept for callers; every variant is the same tab group now. */
  variant?: "header" | "page" | "segmented";
}) => (
  <TabScroll>
    <nav
      aria-label={ariaLabel}
      className={cn(TAB_TRACK, "self-start", PHONE_TRACK, className)}
    >
      <TabThumb
        count={tabs.length}
        index={tabs.findIndex((tab) => tab.current)}
      />
      {tabs.map((tab) => {
        const content = (
          <>
            {tab.label}
            {tab.count === undefined ? null : (
              <span className="text-wz-fg-4 text-[12px] font-normal tabular-nums">
                {tab.count}
              </span>
            )}
          </>
        );
        const current = tab.current ? ("page" as const) : undefined;
        if (tab.href) {
          return Link ? (
            <Link
              aria-current={current}
              className={TAB}
              href={tab.href}
              key={tab.key}
            >
              {content}
            </Link>
          ) : (
            <a
              aria-current={current}
              className={TAB}
              href={tab.href}
              key={tab.key}
            >
              {content}
            </a>
          );
        }
        return (
          <button
            aria-current={current}
            className={TAB}
            key={tab.key}
            onClick={tab.onSelect}
            type="button"
          >
            {content}
          </button>
        );
      })}
    </nav>
  </TabScroll>
);
