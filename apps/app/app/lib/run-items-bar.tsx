import { cn } from "@repo/design-system";

import { type ItemCounts, summarizeItems } from "./run-items";

export { type ItemCounts, summarizeItems } from "./run-items";

/**
 * A 6px stacked bar of a run's items: succeeded, failed, unknown and still
 * running, in proportion.
 */
export const RunItemsBar = ({
  className,
  counts,
}: {
  className?: string | undefined;
  counts: ItemCounts;
}) => {
  const { failed, running, succeeded, total, unknown } = summarizeItems(counts);
  const width = (value: number) =>
    total > 0 ? `${(value / total) * 100}%` : "0%";
  return (
    <div
      aria-hidden="true"
      className={cn(
        "bg-border flex h-1.5 overflow-hidden rounded-full",
        className
      )}
    >
      <div
        className="bg-(--status-success-dot)"
        style={{ width: width(succeeded) }}
      />
      <div
        className="bg-(--status-danger-dot)"
        style={{ width: width(failed) }}
      />
      <div
        className="bg-(--status-unknown-bg)"
        style={{ width: width(unknown) }}
      />
      <div
        className="bg-(--status-info-dot)"
        style={{ width: width(running) }}
      />
    </div>
  );
};
