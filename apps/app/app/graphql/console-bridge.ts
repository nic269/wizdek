"use client";

import { useSyncExternalStore } from "react";

/**
 * What the console tells the sidebar: the saved query its open tab holds, and
 * the one just saved, which the sidebar lights for a moment.
 */
export interface ConsoleBridge {
  activeSavedId: string | null;
  freshSavedId: string | null;
}

const EMPTY: ConsoleBridge = { activeSavedId: null, freshSavedId: null };
let current = EMPTY;
const listeners = new Set<() => void>();

export const setConsoleBridge = (patch: Partial<ConsoleBridge>) => {
  const next = { ...current, ...patch };
  if (
    next.activeSavedId === current.activeSavedId &&
    next.freshSavedId === current.freshSavedId
  ) {
    return;
  }
  current = next;
  for (const listener of listeners) {
    listener();
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useConsoleBridge = () =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => EMPTY
  );
