"use client";

import { useCallback, useState } from "react";
import type { createConsoleStorage } from "./console-storage";

type ConsoleStorage = ReturnType<typeof createConsoleStorage>;

export interface HistoryEntry {
  favorite: boolean;
  id: string;
  operationName: string | null;
  query: string;
  ranAt: string;
  variables: string;
}

const KEY = "run-history";
/** Runs kept besides favorites, newest first. */
const LIMIT = 30;

const read = (storage: ConsoleStorage): HistoryEntry[] => {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as HistoryEntry[]) : [];
  } catch {
    return [];
  }
};

/** Every run of this user in this organization, with favorites kept first. */
export const useConsoleHistory = (storage: ConsoleStorage) => {
  const [entries, setEntries] = useState(() => read(storage));
  const write = useCallback(
    (update: (list: HistoryEntry[]) => HistoryEntry[]) =>
      setEntries((list) => {
        const next = update(list);
        try {
          storage.setItem(KEY, JSON.stringify(next));
        } catch {
          // Without storage the history lasts for this page only.
        }
        return next;
      }),
    [storage]
  );

  const record = useCallback(
    (run: Omit<HistoryEntry, "favorite" | "id" | "ranAt">) =>
      write((list) => {
        const same = list.find(
          (item) => item.query === run.query && item.variables === run.variables
        );
        const entry: HistoryEntry = {
          ...run,
          favorite: same?.favorite ?? false,
          id: same?.id ?? crypto.randomUUID(),
          ranAt: new Date().toISOString(),
        };
        const rest = list.filter((item) => item !== same);
        const favorites = rest.filter((item) => item.favorite);
        const recent = rest.filter((item) => !item.favorite);
        return [entry, ...favorites, ...recent].slice(
          0,
          LIMIT + favorites.length
        );
      }),
    [write]
  );

  const toggleFavorite = useCallback(
    (id: string) =>
      write((list) =>
        list.map((entry) =>
          entry.id === id ? { ...entry, favorite: !entry.favorite } : entry
        )
      ),
    [write]
  );

  const sorted = [...entries].sort(
    (a, b) => Number(b.favorite) - Number(a.favorite)
  );
  return { entries: sorted, record, toggleFavorite };
};
