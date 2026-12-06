/** Counts of a run's items by status, across its steps. */
export type ItemCounts = Record<string, number>;

export const summarizeItems = (counts: ItemCounts) => {
  const succeeded = counts.SUCCEEDED ?? 0;
  const failed = counts.FAILED ?? 0;
  const unknown = counts.UNKNOWN ?? 0;
  const running = (counts.PENDING ?? 0) + (counts.IN_PROGRESS ?? 0);
  return {
    failed,
    running,
    succeeded,
    total: succeeded + failed + unknown + running,
    unknown,
  };
};
