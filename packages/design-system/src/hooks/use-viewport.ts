"use client";

import { useSyncExternalStore } from "react";

/** The widths the layout changes at: tablet, tablet landscape and desktop. */
export const TABLET = 640;
export const TABLET_WIDE = 1024;
export const DESKTOP = 1280;

/** Whether the viewport is at least `width` wide, read now. */
export const isAtLeast = (width: number) =>
  window.matchMedia(`(min-width: ${width}px)`).matches;

/** Whether the viewport is at least `width` wide; false while rendering on the server. */
export const useMinWidth = (width: number) =>
  useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(`(min-width: ${width}px)`);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => isAtLeast(width),
    () => false
  );

/**
 * Whether the viewport is phone-sized (under 640px). Lists render as cards
 * there. On the server it says true; lists fill in after their data loads,
 * by when it has the real width.
 */
export const usePhone = () => !useMinWidth(TABLET);
