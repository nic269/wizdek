"use client";

import {
  Button,
  cn,
  Input,
  LoaderCircle,
  Plus,
  TriangleAlert,
  X,
} from "@repo/design-system";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { useMemo, useRef, useState } from "react";
import { plural } from "../../lib/format";
import { typeLabel } from "./metafield-types";
import {
  CREATE,
  type CreateRow,
  createInput,
  isFilled,
  newRow,
  runMutation,
  validateRows,
} from "./metafields-api";
import { MetaobjectPicker, NATIVE_SELECT } from "./metaobject-picker";
import { needsMetaobject } from "./metaobject-validation";

const GRID =
  "grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1.1fr)_148px_minmax(0,1fr)_32px] gap-2";
const FIELD = "h-[34px] rounded-[8px] px-2.5";
/** Rows one batch can hold. */
const MAX_ROWS = 50;

/** The common types first, as on the board; the rest follow by name. */
const PREFERRED = [
  "single_line_text_field",
  "multi_line_text_field",
  "rich_text_field",
  "number_integer",
  "number_decimal",
  "boolean",
  "date",
  "url",
  "color",
  "json",
  "file_reference",
  "product_reference",
  "collection_reference",
  "metaobject_reference",
];
const rank = (type: string) => {
  const index = PREFERRED.indexOf(type);
  return index < 0 ? PREFERRED.length : index;
};

const message = (cause: unknown) =>
  cause instanceof Error ? cause.message : "Shopify didn't accept it.";

/** Creates several definitions in one pass, in a wide right drawer. */
export function CreateDrawer({
  existing,
  onClose,
  onCreated,
  open,
  ownerType,
  resourceLower,
  storeId,
  storeName,
  types,
}: {
  existing: ReadonlySet<string>;
  onClose: () => void;
  /** Called with the keys created, once Shopify confirmed them. */
  onCreated: (keys: string[]) => Promise<void>;
  open: boolean;
  ownerType: string;
  resourceLower: string;
  storeId: string;
  storeName: string;
  types: readonly { name: string }[];
}) {
  return (
    <Sheet onOpenChange={(next) => (next ? null : onClose())} open={open}>
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-[min(860px,calc(100%-16px))]"
        side="right"
      >
        {open ? (
          <CreateForm
            existing={existing}
            onClose={onClose}
            onCreated={onCreated}
            ownerType={ownerType}
            resourceLower={resourceLower}
            storeId={storeId}
            storeName={storeName}
            types={types}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function CreateForm({
  existing,
  onClose,
  onCreated,
  ownerType,
  resourceLower,
  storeId,
  storeName,
  types,
}: {
  existing: ReadonlySet<string>;
  onClose: () => void;
  onCreated: (keys: string[]) => Promise<void>;
  ownerType: string;
  resourceLower: string;
  storeId: string;
  storeName: string;
  types: readonly { name: string }[];
}) {
  const [rows, setRows] = useState<CreateRow[]>(() => [newRow(), newRow()]);
  const [partial, setPartial] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const supported = useMemo(
    () => new Set(types.map((type) => type.name)),
    [types]
  );
  const options = useMemo(
    () =>
      [...supported]
        .filter((name) => !name.startsWith("list."))
        .sort(
          (a, b) =>
            rank(a) - rank(b) || typeLabel(a).localeCompare(typeLabel(b))
        ),
    [supported]
  );
  const filled = rows.filter(isFilled).length;
  const update = (id: string, patch: Partial<CreateRow>) =>
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );

  const submit = async () => {
    if (lock.current) {
      return;
    }
    const errors = validateRows(rows, existing, storeName);
    setRows((current) =>
      current.map((row) => ({ ...row, error: errors.get(row.id) ?? "" }))
    );
    const ready = rows.filter((row) => errors.get(row.id) === "");
    if (!ready.length || ready.length < errors.size) {
      return;
    }
    lock.current = true;
    setBusy(true);
    setPartial("");
    const failed = new Map<string, string>();
    const created: string[] = [];
    for (const row of ready) {
      try {
        await runMutation(storeId, CREATE, {
          definition: createInput(row, ownerType),
        });
        created.push(row.identifier.trim());
      } catch (cause) {
        failed.set(row.id, message(cause));
      }
    }
    if (created.length) {
      await onCreated(created).catch(() => undefined);
    }
    lock.current = false;
    setBusy(false);
    if (!failed.size) {
      onClose();
      return;
    }
    setRows(
      ready
        .filter((row) => failed.has(row.id))
        .map((row) => ({ ...row, error: failed.get(row.id) ?? "" }))
    );
    const done = created.length
      ? `${plural(created.length, "definition was", "definitions were")} created. `
      : "";
    setPartial(
      `${done}${failed.size} couldn't be created — fix the ${failed.size === 1 ? "row" : "rows"} below and try again.`
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SheetHeader>
        <SheetTitle>Create {resourceLower} definitions</SheetTitle>
        <SheetDescription>
          On {storeName}. Each row becomes one metafield definition.
        </SheetDescription>
      </SheetHeader>
      <SheetBody>
        {partial ? (
          <div
            className="text-wz-red-5 flex gap-2.5 rounded-[10px] border border-[color-mix(in_srgb,var(--wz-red)_25%,transparent)] bg-[color-mix(in_srgb,var(--wz-red)_8%,transparent)] p-3 text-[13px]"
            role="alert"
          >
            <TriangleAlert
              aria-hidden="true"
              className="mt-px size-4 flex-none"
            />
            <span>{partial}</span>
          </div>
        ) : null}
        <div className="flex flex-col gap-2.5">
          <div className={cn(GRID, "text-wz-fg-4 text-[12px]")}>
            <span>Name</span>
            <span>Namespace and key</span>
            <span>Type</span>
            <span>Values</span>
            <span>Description</span>
            <span />
          </div>
          {rows.map((row, index) => (
            <RowEditor
              busy={busy}
              index={index}
              key={row.id}
              onChange={(patch) => update(row.id, patch)}
              onRemove={() =>
                setRows((current) => {
                  const next = current.filter((item) => item.id !== row.id);
                  return next.length ? next : [newRow()];
                })
              }
              options={options}
              row={row}
              storeId={storeId}
              supported={supported}
            />
          ))}
        </div>
        <div>
          <Button
            className="text-wz-fg px-2"
            disabled={busy || rows.length >= MAX_ROWS}
            onClick={() => setRows((current) => [...current, newRow()])}
            type="button"
            variant="ghost"
          >
            <Plus aria-hidden="true" />
            Add row
          </Button>
        </div>
      </SheetBody>
      <SheetFooter>
        <span className="text-wz-fg-4 flex-1 text-[12.5px]">
          Namespace and key can't be changed after creation.
        </span>
        <Button disabled={busy} onClick={onClose} type="button" variant="ghost">
          Cancel
        </Button>
        <Button
          aria-busy={busy}
          className="min-w-[170px]"
          disabled={busy || filled === 0}
          onClick={submit}
          type="button"
        >
          {busy ? (
            <span className="wz-swap gap-1.5">
              <LoaderCircle aria-hidden="true" className="animate-spin" />
              Creating…
            </span>
          ) : (
            <span className="wz-swap">
              {filled > 1
                ? `Create ${filled} definitions`
                : "Create definition"}
            </span>
          )}
        </Button>
      </SheetFooter>
    </div>
  );
}

function RowEditor({
  busy,
  index,
  onChange,
  onRemove,
  options,
  row,
  storeId,
  supported,
}: {
  busy: boolean;
  index: number;
  onChange: (patch: Partial<CreateRow>) => void;
  onRemove: () => void;
  options: readonly string[];
  row: CreateRow;
  storeId: string;
  supported: ReadonlySet<string>;
}) {
  const number = index + 1;
  const label = typeLabel(row.type);
  const canList = supported.has(`list.${row.type}`);
  let note = "";
  if (!canList) {
    note = `${label} holds one value only.`;
  } else if (row.list) {
    note = "Stores a list of values, in order.";
  }
  return (
    <div className="flex flex-col gap-1">
      <div className={cn(GRID, "items-center")}>
        <Input
          aria-label={`Row ${number} name`}
          className={FIELD}
          disabled={busy}
          maxLength={255}
          onChange={(event) =>
            onChange({ error: "", name: event.target.value })
          }
          placeholder="Fabric"
          value={row.name}
        />
        <Input
          aria-invalid={Boolean(row.error)}
          aria-label={`Row ${number} namespace and key`}
          className={cn(FIELD, "font-mono text-[12.5px]")}
          disabled={busy}
          onChange={(event) =>
            onChange({ error: "", identifier: event.target.value })
          }
          placeholder="custom.fabric"
          spellCheck={false}
          value={row.identifier}
        />
        <select
          aria-label={`Row ${number} type`}
          className={NATIVE_SELECT}
          disabled={busy}
          onChange={(event) => {
            const type = event.target.value;
            onChange({
              error: "",
              list: row.list && supported.has(`list.${type}`),
              metaobjectIds: [],
              type,
            });
          }}
          value={row.type}
        >
          {options.map((type) => (
            <option key={type} value={type}>
              {typeLabel(type)}
            </option>
          ))}
        </select>
        <fieldset
          aria-label={`Row ${number} values`}
          className="border-wz-border bg-wz-inset relative m-0 grid min-w-0 grid-cols-2 rounded-[8px] border p-0.5"
        >
          <span
            aria-hidden="true"
            className="wz-thumb bg-wz-thumb absolute top-0.5 bottom-0.5 left-0.5 w-[calc((100%-4px)/2)] rounded-[6px] shadow-[inset_0_0_0_1px_var(--wz-thumb-ring)]"
            style={{ transform: `translateX(${row.list ? 100 : 0}%)` }}
          />
          {(
            [
              ["One value", false],
              ["List", true],
            ] as const
          ).map(([text, list]) => (
            <label
              className="text-wz-fg-4 hover:text-wz-fg has-checked:text-wz-fg has-focus-visible:ring-wz-accent relative grid h-7 place-items-center rounded-[6px] px-1.5 text-[12.5px] whitespace-nowrap has-checked:font-medium has-focus-visible:ring-2 has-disabled:cursor-not-allowed has-disabled:opacity-40"
              key={text}
              title={list && !canList ? `${label} can’t be a list` : undefined}
            >
              <input
                checked={row.list === list}
                className="sr-only"
                disabled={busy || (list && !canList)}
                name={`values-${row.id}`}
                onChange={() => onChange({ list })}
                type="radio"
              />
              {text}
            </label>
          ))}
        </fieldset>
        <Input
          aria-label={`Row ${number} description`}
          className={FIELD}
          disabled={busy}
          onChange={(event) => onChange({ description: event.target.value })}
          placeholder="Optional"
          value={row.description}
        />
        <Button
          aria-label={`Remove row ${number}`}
          className="size-[30px] p-0"
          disabled={busy}
          onClick={onRemove}
          type="button"
          variant="ghost"
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      {needsMetaobject(row.type) ? (
        <div className="flex flex-col gap-1.5 pt-1 pl-0.5">
          <span className="text-wz-fg-3 text-[12px]">Points to</span>
          <MetaobjectPicker
            disabled={busy}
            ids={row.metaobjectIds}
            invalid={Boolean(row.error) && !row.metaobjectIds.length}
            label={`Row ${number} metaobject`}
            onChange={(metaobjectIds) => onChange({ error: "", metaobjectIds })}
            rowId={row.id}
            storeId={storeId}
            type={row.type}
          />
        </div>
      ) : null}
      {note ? (
        <span className="text-wz-fg-4 pl-0.5 text-[12px]">{note}</span>
      ) : null}
      {row.error ? (
        <span className="text-wz-red-3 pl-0.5 text-[12px]">{row.error}</span>
      ) : null}
    </div>
  );
}
