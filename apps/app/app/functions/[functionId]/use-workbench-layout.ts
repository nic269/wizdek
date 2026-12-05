"use client";

import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "wizdek.functions.workbench-layout";

export const FILE_TREE_WIDTH = { default: 200, max: 480, min: 140 } as const;

interface WorkbenchLayout {
  filesWidth: number;
  showFiles: boolean;
  showPanel: boolean;
}

const DEFAULT_LAYOUT: WorkbenchLayout = {
  filesWidth: FILE_TREE_WIDTH.default,
  showFiles: true,
  showPanel: true,
};

export const clampFilesWidth = (width: number) =>
  Math.round(
    Math.min(FILE_TREE_WIDTH.max, Math.max(FILE_TREE_WIDTH.min, width))
  );

const readLayout = (): WorkbenchLayout => {
  try {
    const stored = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY) ?? "null"
    ) as Partial<WorkbenchLayout> | null;
    if (!stored || typeof stored !== "object") {
      return DEFAULT_LAYOUT;
    }
    return {
      filesWidth:
        typeof stored.filesWidth === "number"
          ? clampFilesWidth(stored.filesWidth)
          : DEFAULT_LAYOUT.filesWidth,
      showFiles: stored.showFiles !== false,
      showPanel: stored.showPanel !== false,
    };
  } catch {
    return DEFAULT_LAYOUT;
  }
};

/**
 * Which workbench panes show and how wide the file tree is. Remembered in
 * this browser only; a blocked storage just means the defaults each visit.
 */
export function useWorkbenchLayout() {
  const [layout, setLayout] = useState(DEFAULT_LAYOUT);

  // Read after mounting so the server render and the first client render match.
  useEffect(() => {
    setLayout(readLayout());
  }, []);

  const update = useCallback((change: Partial<WorkbenchLayout>) => {
    setLayout((current) => {
      const next = { ...current, ...change };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage is optional.
      }
      return next;
    });
  }, []);

  const openPanel = useCallback(() => update({ showPanel: true }), [update]);

  return {
    ...layout,
    openPanel,
    setFilesWidth: (width: number) =>
      update({ filesWidth: clampFilesWidth(width) }),
    toggleFiles: () => update({ showFiles: !layout.showFiles }),
    togglePanel: () => update({ showPanel: !layout.showPanel }),
  };
}

export type WorkbenchLayoutState = ReturnType<typeof useWorkbenchLayout>;
