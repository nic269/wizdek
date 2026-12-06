"use client";

import { Button, cn, LoaderCircle } from "@repo/design-system";
import { Checkbox } from "@repo/design-system/components/ui/checkbox";
import { Skeleton } from "@repo/design-system/components/ui/skeleton";
import { useEffect, useRef, useState } from "react";
import { plural } from "../../lib/format";
import { baseType, typeLabel } from "./metafield-types";
import { type Definition, definitionKey } from "./metafields-api";

const GRID =
  "grid grid-cols-[28px_minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,1.4fr)_92px_150px] items-center gap-3 px-4";
const SMALL = "h-7 px-2.5 text-[12.5px]";
const SKELETON_WIDTHS = ["w-2/5", "w-1/3", "w-1/2", "w-2/5"];

const METAOBJECT_VALIDATION = "metaobject_definition_id";

/** "Metaobject reference · Size chart" when the metaobject is known. */
const typeText = (
  definition: Definition,
  metaobjectNames: ReadonlyMap<string, string>
) => {
  const label = typeLabel(baseType(definition.type.name));
  const target = definition.validations.find(
    (validation) => validation.name === METAOBJECT_VALIDATION
  );
  const name = target ? metaobjectNames.get(target.value) : undefined;
  return name ? `${label} · ${name}` : label;
};

export type DeleteMode = "definition" | "values";

export function DefinitionsTable({
  canMutate,
  flash,
  loading,
  metaobjectNames,
  onDelete,
  onEdit,
  onSelect,
  resource,
  rows,
  search,
  selected,
}: {
  canMutate: boolean;
  /** Keys of rows just created or saved. */
  flash: ReadonlySet<string>;
  loading: boolean;
  metaobjectNames: ReadonlyMap<string, string>;
  /** Resolves true once deleted; a failure is reported by the caller. */
  onDelete: (definition: Definition, mode: DeleteMode) => Promise<boolean>;
  onEdit: (definition: Definition) => void;
  onSelect: (ids: ReadonlySet<string>) => void;
  resource: { label: string; one: string };
  rows: readonly Definition[];
  search: string;
  selected: ReadonlySet<string>;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  if (loading) {
    return (
      <section
        aria-label="Definitions"
        className="bg-wz-panel border-wz-line-2 overflow-hidden rounded-[12px] border"
      >
        <span className="sr-only" role="status">
          Loading definitions…
        </span>
        {SKELETON_WIDTHS.map((width, index) => (
          <div
            className={cn(
              GRID,
              "border-wz-line-1 min-h-14 border-t first:border-t-0"
            )}
            // biome-ignore lint/suspicious/noArrayIndexKey: Static placeholder rows.
            key={index}
          >
            <Skeleton className="size-[15px] rounded-[4px]" />
            <Skeleton className={cn("h-2.5", width)} />
            <Skeleton className="h-2.5 w-3/5" />
            <Skeleton className="h-2.5 w-2/5" />
            <span />
            <span />
          </div>
        ))}
      </section>
    );
  }
  const chosen = rows.filter((row) => selected.has(row.id)).length;
  const toggle = (id: string, on: boolean) => {
    const next = new Set(selected);
    if (on) {
      next.add(id);
    } else {
      next.delete(id);
    }
    onSelect(next);
  };
  return (
    <section
      aria-label="Definitions"
      className="bg-wz-panel border-wz-line-2 overflow-hidden rounded-[12px] border"
    >
      <table className="block w-full">
        <thead className="block">
          <tr className={cn(GRID, "text-wz-fg-4 py-2.5 text-[12px]")}>
            <th className="flex font-normal">
              <Checkbox
                aria-label="Select all visible definitions"
                checked={rows.length > 0 && chosen === rows.length}
                disabled={!rows.length}
                indeterminate={chosen > 0 && chosen < rows.length}
                onCheckedChange={(checked) => {
                  const next = new Set(selected);
                  for (const row of rows) {
                    if (checked) {
                      next.add(row.id);
                    } else {
                      next.delete(row.id);
                    }
                  }
                  onSelect(next);
                }}
              />
            </th>
            <th className="text-left font-normal">Name</th>
            <th className="text-left font-normal">Namespace and key</th>
            <th className="text-left font-normal">Type</th>
            <th className="text-left font-normal">Values</th>
            <th>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="block">
          {rows.map((row) => (
            <DefinitionRow
              canMutate={canMutate}
              confirming={confirming === row.id}
              definition={row}
              flash={flash.has(definitionKey(row))}
              key={row.id}
              metaobjectNames={metaobjectNames}
              onAsk={() => setConfirming(row.id)}
              onCancel={() => setConfirming(null)}
              onDelete={async (mode) => {
                if (await onDelete(row, mode)) {
                  setConfirming(null);
                }
              }}
              onEdit={() => {
                setConfirming(null);
                onEdit(row);
              }}
              onToggle={(on) => toggle(row.id, on)}
              resource={resource}
              selected={selected.has(row.id)}
            />
          ))}
        </tbody>
      </table>
      {rows.length === 0 ? (
        <div className="border-wz-line-1 text-wz-fg-4 border-t px-4 py-[18px]">
          No definitions match “{search}”.
        </div>
      ) : null}
    </section>
  );
}

function DefinitionRow({
  canMutate,
  confirming,
  definition,
  flash,
  metaobjectNames,
  onAsk,
  onCancel,
  onDelete,
  onEdit,
  onToggle,
  resource,
  selected,
}: {
  canMutate: boolean;
  confirming: boolean;
  definition: Definition;
  flash: boolean;
  metaobjectNames: ReadonlyMap<string, string>;
  onAsk: () => void;
  onCancel: () => void;
  onDelete: (mode: DeleteMode) => Promise<void>;
  onEdit: () => void;
  onToggle: (on: boolean) => void;
  resource: { label: string; one: string };
  selected: boolean;
}) {
  const key = definitionKey(definition);
  const list = definition.type.name.startsWith("list.");
  return (
    <tr
      className={cn(
        "border-wz-line-1 hover:bg-wz-subtle block border-t",
        selected &&
          "bg-[color-mix(in_srgb,var(--wz-accent)_6%,transparent)] hover:bg-[color-mix(in_srgb,var(--wz-accent)_6%,transparent)]",
        flash && "wz-flash"
      )}
      data-testid={`definition-${key}`}
    >
      <td className={cn(GRID, "min-h-14")}>
        <span className="flex">
          <Checkbox
            aria-label={`Select ${key}`}
            checked={selected}
            onCheckedChange={(checked) => onToggle(Boolean(checked))}
          />
        </span>
        <span className="flex min-w-0 flex-col gap-px">
          <span className="truncate font-medium">{definition.name}</span>
          {definition.description ? (
            <span className="text-wz-fg-4 truncate text-[12.5px]">
              {definition.description}
            </span>
          ) : null}
        </span>
        <span className="text-wz-fg-2 truncate font-mono text-[12.5px]">
          {key}
        </span>
        <span className="text-wz-fg-3 flex min-w-0 items-center gap-1.5 text-[13px]">
          <span className="truncate">
            {typeText(definition, metaobjectNames)}
          </span>
          {list ? (
            <span className="text-wz-fg-2 bg-wz-line-2 inline-flex h-5 items-center rounded-full px-[7px] text-[11px] font-medium whitespace-nowrap">
              List
            </span>
          ) : null}
        </span>
        <span className="text-wz-fg-4 text-[13px] tabular-nums">
          {definition.metafieldsCount
            ? definition.metafieldsCount.toLocaleString("en-US")
            : "—"}
        </span>
        <span className="flex justify-end gap-1.5">
          <Button
            className={SMALL}
            disabled={!canMutate}
            onClick={onEdit}
            title={
              canMutate ? undefined : "Needs the graphql:mutate permission"
            }
            variant="secondary"
          >
            Edit
          </Button>
          <Button
            className={cn(SMALL, "text-wz-red-3")}
            disabled={!canMutate || confirming}
            onClick={onAsk}
            title={
              canMutate ? undefined : "Needs the graphql:mutate permission"
            }
            variant="ghost"
          >
            Delete
          </Button>
        </span>
      </td>
      {confirming ? (
        <DeleteConfirm
          count={definition.metafieldsCount}
          definitionKey={key}
          onCancel={onCancel}
          onDelete={onDelete}
          resource={resource}
        />
      ) : null}
    </tr>
  );
}

/** Asks before deleting, and whether the stored values go too. */
function DeleteConfirm({
  count,
  definitionKey: key,
  onCancel,
  onDelete,
  resource,
}: {
  count: number;
  definitionKey: string;
  onCancel: () => void;
  onDelete: (mode: DeleteMode) => Promise<void>;
  resource: { label: string; one: string };
}) {
  const [busy, setBusy] = useState<DeleteMode | null>(null);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    keep.current?.focus();
  }, []);
  const run = async (mode: DeleteMode) => {
    setBusy(mode);
    try {
      await onDelete(mode);
    } finally {
      setBusy(null);
    }
  };
  const spinner = (
    <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
  );
  return (
    <td
      className="wz-up flex flex-wrap items-center gap-2 px-4 pb-3 pl-[56px]"
      role="alert"
    >
      <span className="text-wz-red-5 min-w-0 flex-1 text-[13px] leading-[1.4]">
        Delete <span className="font-mono text-[12.5px]">{key}</span>?{" "}
        {count
          ? `${plural(count, resource.one, resource.label.toLowerCase())} ${count === 1 ? "has" : "have"} a value. Keep the values in Shopify, or delete them too. This can't be undone.`
          : "No values are stored in it."}
      </span>
      <Button
        className={SMALL}
        disabled={busy !== null}
        onClick={onCancel}
        ref={keep}
        variant="ghost"
      >
        Keep
      </Button>
      {count ? (
        <>
          <Button
            aria-busy={busy === "definition"}
            className={SMALL}
            disabled={busy !== null}
            onClick={() => run("definition")}
            variant="secondary"
          >
            {busy === "definition" ? spinner : null}
            Delete definition only
          </Button>
          <Button
            aria-busy={busy === "values"}
            className={SMALL}
            disabled={busy !== null}
            onClick={() => run("values")}
            variant="danger"
          >
            {busy === "values" ? spinner : null}
            Delete with values
          </Button>
        </>
      ) : (
        <Button
          aria-busy={busy !== null}
          className={SMALL}
          disabled={busy !== null}
          onClick={() => run("definition")}
          variant="danger"
        >
          {busy ? spinner : null}
          Delete
        </Button>
      )}
    </td>
  );
}
