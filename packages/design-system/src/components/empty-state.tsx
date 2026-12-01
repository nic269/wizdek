import type { ReactNode } from "react";
import { cn } from "../lib/cn";

/** An empty view: an icon tile, a title, one sentence and one action, centred. */
export const EmptyState = ({
  icon,
  iconTile = true,
  title,
  description,
  action,
  note,
  className,
}: {
  icon?: ReactNode | undefined;
  /** Draws the icon on a 44px tile; off for a group of chips. */
  iconTile?: boolean | undefined;
  title: string;
  description?: ReactNode | undefined;
  action?: ReactNode | undefined;
  /** A muted line under the action, such as who may perform it. */
  note?: ReactNode | undefined;
  className?: string | undefined;
}) => (
  <div
    className={cn(
      "flex flex-col items-center gap-2.5 px-6 py-12 text-center",
      className
    )}
  >
    {icon && !iconTile ? <div className="mb-1">{icon}</div> : null}
    {icon && iconTile ? (
      <div className="rounded-card bg-sunken text-muted-foreground grid size-11 place-items-center shadow-[inset_0_0_0_1px_var(--border)] [&_svg]:size-5">
        {icon}
      </div>
    ) : null}
    <h2 className="text-sm leading-[22px] font-semibold tracking-[-0.01em]">
      {title}
    </h2>
    {description ? (
      <p className="text-muted-foreground max-w-[420px] text-sm leading-normal text-pretty">
        {description}
      </p>
    ) : null}
    {action ? <div className="mt-2">{action}</div> : null}
    {note ? (
      <p className="text-muted-foreground text-sm leading-[1.4]">{note}</p>
    ) : null}
  </div>
);
