"use client";

import { Button } from "@repo/design-system";
import { Checkbox } from "@repo/design-system/components/ui/checkbox";
import { useQuery } from "@tanstack/react-query";
import { OptionSelect } from "../../lib/option-select";
import { listMetaobjects } from "./metaobject-api";
import { isMixed } from "./metaobject-validation";

export const metaobjectsKey = (storeId: string) => [
  "metaobject-definitions",
  storeId,
];

/** Which metaobjects a reference field may point to, on one store. */
export function MetaobjectPicker({
  disabled,
  ids,
  invalid,
  label,
  onChange,
  rowId,
  storeId,
  type,
}: {
  disabled: boolean;
  ids: string[];
  invalid: boolean;
  label: string;
  onChange: (ids: string[]) => void;
  rowId: string;
  storeId: string;
  type: string;
}) {
  const query = useQuery({
    queryFn: () => listMetaobjects(storeId),
    queryKey: metaobjectsKey(storeId),
  });
  if (query.isPending) {
    return (
      <span className="text-wz-fg-4 text-[12px]" role="status">
        Loading metaobjects…
      </span>
    );
  }
  if (query.error) {
    return (
      <span
        className="text-wz-red-3 flex items-center gap-2 text-[12px]"
        role="alert"
      >
        Couldn't load metaobjects: {query.error.message}
        <Button
          className="h-7 px-2 text-[12px]"
          disabled={query.isFetching}
          onClick={() => query.refetch()}
          type="button"
          variant="secondary"
        >
          Retry
        </Button>
      </span>
    );
  }
  const options = query.data ?? [];
  if (!options.length) {
    return (
      <span className="text-wz-fg-4 text-[12px]">
        This store has no metaobject definitions. Create one in Shopify first.
      </span>
    );
  }
  if (!isMixed(type)) {
    return (
      <OptionSelect
        aria-invalid={invalid}
        aria-label={label}
        className="h-[34px] max-w-[320px]"
        disabled={disabled}
        onValueChange={(next) => onChange([next])}
        options={options.map((option) => ({
          label: option.name,
          value: option.id,
        }))}
        placeholder="Choose a metaobject…"
        value={ids[0] ?? null}
      />
    );
  }
  return (
    <fieldset
      aria-invalid={invalid}
      className="m-0 flex flex-wrap gap-x-4 gap-y-2 border-0 p-0"
    >
      <legend className="sr-only">{label}</legend>
      {options.map((option) => {
        const id = `${rowId}-${option.id}`;
        return (
          <label
            className="flex items-center gap-2 text-[13px]"
            htmlFor={id}
            key={option.id}
          >
            <Checkbox
              checked={ids.includes(option.id)}
              disabled={disabled}
              id={id}
              onCheckedChange={(checked) =>
                onChange(
                  checked
                    ? [...ids, option.id]
                    : ids.filter((item) => item !== option.id)
                )
              }
            />
            {option.name}
          </label>
        );
      })}
    </fieldset>
  );
}
