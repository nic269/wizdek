"use client";

import {
  ChevronDown,
  cn,
  PICKER_FIELD,
  PickerFieldValue,
  SHELL_POPUP,
} from "@repo/design-system";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@repo/design-system/components/ui/popover";
import { useState } from "react";
import { PICKER_OPTION, PickerTick, StorePicker } from "../../lib/store-picker";
import { RESOURCES, type Resource, type ResourceCounts } from "./resources";

/** The last breadcrumb: the resource, with a list to switch it. */
export function ResourcePicker({
  counts,
  field = false,
  onPick,
  resource,
}: {
  counts: ResourceCounts | undefined;
  /** As a page field (phones) in place of the last breadcrumb. */
  field?: boolean;
  onPick: (resource: Resource) => void;
  resource: Resource;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        aria-label={`Switch resource, current ${resource.label}`}
        className={
          field
            ? PICKER_FIELD
            : "text-wz-fg hover:bg-wz-active focus-visible:ring-wz-accent -ml-1.5 inline-flex h-7 items-center gap-1.5 rounded-[7px] border-0 bg-transparent pr-1.5 pl-2 text-[13px] font-medium outline-none focus-visible:ring-2"
        }
      >
        {field ? (
          <PickerFieldValue label="Resource">
            <span className="truncate">{resource.label}</span>
          </PickerFieldValue>
        ) : (
          resource.label
        )}
        <ChevronDown aria-hidden="true" className="text-wz-fg-4 size-3.5" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className={cn(SHELL_POPUP, "max-h-[420px] w-60 overflow-auto p-1")}
        sideOffset={6}
      >
        <div aria-label="Resource" className="flex flex-col" role="listbox">
          {RESOURCES.map((item) => (
            <button
              aria-selected={item.slug === resource.slug}
              className={cn(PICKER_OPTION, "py-[7px]")}
              key={item.slug}
              onClick={() => {
                setOpen(false);
                onPick(item);
              }}
              role="option"
              type="button"
            >
              <PickerTick on={item.slug === resource.slug} />
              <span className="flex-1">{item.label}</span>
              <span className="text-wz-fg-4 text-[12px] tabular-nums">
                {counts?.[item.slug] ?? ""}
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * "Store [name · env]" at the right of the header, with a list to switch.
 * Phones pick the store in the page instead.
 */
export function HeaderStorePicker(props: Parameters<typeof StorePicker>[0]) {
  return (
    <span className="flex items-center gap-2 max-sm:hidden" data-wide-only="">
      <span className="text-wz-fg-4 text-[12px]">Store</span>
      <StorePicker {...props} />
    </span>
  );
}
