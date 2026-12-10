"use client";

import {
  Button,
  CardCheck,
  CardChevron,
  CardList,
  cn,
  ListCard,
  LoaderCircle,
} from "@repo/design-system";
import { Checkbox } from "@repo/design-system/components/ui/checkbox";
import { Skeleton } from "@repo/design-system/components/ui/skeleton";
import { useEffect, useRef, useState } from "react";
import { plural } from "../../lib/format";
import { baseType, typeLabel } from "./metafield-types";
import { type Definition, definitionKey } from "./metafields-api";

// Below 1280px the values count joins the type; the key stays.
const GRID =
  "grid grid-cols-[28px_minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,1.4fr)_92px_150px] items-center gap-3 px-4 max-xl:grid-cols-[28px_minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_auto]";
const SMALL = "h-7 px-2.5 text-[12.5px] max-xl:h-8 max-xl:text-[13px]";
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
  phone,
  rows,
  search,
  selected,
  selecting,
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
  /** Phones show a card per definition, with checkboxes in select mode. */
  phone: boolean;
  resource: { label: string; one: string };
  rows: readonly Definition[];
  search: string;
  selected: ReadonlySet<string>;
  selecting: boolean;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  if (phone && !loading) {
    return (
      <DefinitionCards
        canMutate={canMutate}
        flash={flash}
        metaobjectNames={metaobjectNames}
        onEdit={onEdit}
        onSelect={onSelect}
        rows={rows}
        search={search}
        selected={selected}
        selecting={selecting}
      />
    );
  }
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
            <th className="text-left font-normal max-xl:hidden">Values</th>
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
            <span className="xl:hidden">
              {" · "}
              {plural(definition.metafieldsCount, "value")}
            </span>
          </span>
          {list ? (
            <span className="text-wz-fg-2 bg-wz-line-2 inline-flex h-5 items-center rounded-full px-[7px] text-[11px] font-medium whitespace-nowrap">
              List
            </span>
          ) : null}
        </span>
        <span className="text-wz-fg-4 text-[13px] tabular-nums max-xl:hidden">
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
function DeleteConfirm(props: DeleteChoiceProps) {
  return (
    <td
      className="wz-up flex flex-wrap items-center gap-2 px-4 pb-3 pl-[56px]"
      role="alert"
    >
      <DeleteChoice {...props} />
    </td>
  );
}

interface DeleteChoiceProps {
  /** Classes for the buttons, to match where the question is asked. */
  buttonClassName?: string | undefined;
  count: number;
  definitionKey: string;
  onCancel: () => void;
  onDelete: (mode: DeleteMode) => Promise<void>;
  resource: { label: string; one: string };
}

/**
 * The delete question and its answers: keep, delete the definition only, or
 * delete its values too. Its container carries the alert role.
 */
export function DeleteChoice({
  buttonClassName = SMALL,
  count,
  definitionKey: key,
  onCancel,
  onDelete,
  resource,
}: DeleteChoiceProps) {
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
    <>
      <span className="text-wz-red-5 min-w-0 flex-1 text-[13px] leading-[1.4]">
        Delete <span className="font-mono text-[12.5px]">{key}</span>?{" "}
        {count
          ? `${plural(count, resource.one, resource.label.toLowerCase())} ${count === 1 ? "has" : "have"} a value. Keep the values in Shopify, or delete them too. This can't be undone.`
          : "No values are stored in it."}
      </span>
      <Button
        className={buttonClassName}
        disabled={busy !== null}
        onClick={onCancel}
        ref={keep}
        type="button"
        variant="ghost"
      >
        Keep
      </Button>
      {count ? (
        <>
          <Button
            aria-busy={busy === "definition"}
            className={buttonClassName}
            disabled={busy !== null}
            onClick={() => run("definition")}
            type="button"
            variant="secondary"
          >
            {busy === "definition" ? spinner : null}
            Delete definition only
          </Button>
          <Button
            aria-busy={busy === "values"}
            className={buttonClassName}
            disabled={busy !== null}
            onClick={() => run("values")}
            type="button"
            variant="danger"
          >
            {busy === "values" ? spinner : null}
            Delete with values
          </Button>
        </>
      ) : (
        <Button
          aria-busy={busy !== null}
          className={buttonClassName}
          disabled={busy !== null}
          onClick={() => run("definition")}
          type="button"
          variant="danger"
        >
          {busy ? spinner : null}
          Delete
        </Button>
      )}
    </>
  );
}

/** The definitions on phones: a card each, edited from its chevron. */
function DefinitionCards({
  canMutate,
  flash,
  metaobjectNames,
  onEdit,
  onSelect,
  rows,
  search,
  selected,
  selecting,
}: {
  canMutate: boolean;
  flash: ReadonlySet<string>;
  metaobjectNames: ReadonlyMap<string, string>;
  onEdit: (definition: Definition) => void;
  onSelect: (ids: ReadonlySet<string>) => void;
  rows: readonly Definition[];
  search: string;
  selected: ReadonlySet<string>;
  selecting: boolean;
}) {
  if (rows.length === 0) {
    return (
      <section aria-label="Definitions">
        <p className="text-wz-fg-4 m-0 py-6 text-center text-[13px]">
          No definitions match “{search}”.
        </p>
      </section>
    );
  }
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    onSelect(next);
  };
  return (
    <CardList aria-label="Definitions">
      {rows.map((definition) => {
        const key = definitionKey(definition);
        const chosen = selected.has(definition.id);
        return (
          <ListCard
            className={cn(
              "flex-row items-center gap-3",
              flash.has(key) && "wz-flash"
            )}
            data-testid={`definition-${key}`}
            key={definition.id}
            selected={selecting && chosen}
          >
            {selecting ? (
              <CardCheck
                checked={chosen}
                label={`Select ${key}`}
                onToggle={() => toggle(definition.id)}
              />
            ) : null}
            <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate font-medium">{definition.name}</span>
                {definition.type.name.startsWith("list.") ? (
                  <span className="bg-wz-fill text-wz-fg-3 inline-flex h-5 flex-none items-center rounded-full px-[7px] text-[11.5px]">
                    List
                  </span>
                ) : null}
              </span>
              <span className="text-wz-fg-3 truncate font-mono text-[12px]">
                {key}
              </span>
              <span className="text-wz-fg-4 truncate text-[12.5px]">
                {typeText(definition, metaobjectNames)} ·{" "}
                {plural(definition.metafieldsCount, "value")}
              </span>
            </span>
            {selecting ? null : (
              <button
                aria-label={`Edit ${definition.name}`}
                className="-mr-1.5 grid h-10 w-9 flex-none place-items-center disabled:opacity-45"
                disabled={!canMutate}
                onClick={() => onEdit(definition)}
                type="button"
              >
                <CardChevron />
              </button>
            )}
          </ListCard>
        );
      })}
    </CardList>
  );
}
