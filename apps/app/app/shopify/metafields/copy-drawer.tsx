"use client";

import { Button, cn, EnvPill, LoaderCircle, toast } from "@repo/design-system";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { plural } from "../../lib/format";
import type { Store } from "../../lib/queries";
import {
  buildCopyInput,
  type CopyDefinition,
  copyBlockReason,
  defaultMappings,
  loadCopyDefinitions,
  referenceKeys,
} from "./copy-api";
import { typeLabel } from "./metafield-types";
import {
  CREATE,
  type Definition,
  definitionKey,
  listDefinitions,
  runMutation,
} from "./metafields-api";
import { listMetaobjects, type MetaobjectDefinition } from "./metaobject-api";
import { NATIVE_SELECT } from "./metaobject-picker";
import { needsMetaobject } from "./metaobject-validation";
import { resourceCountsKey } from "./resources";

const errorText = (cause: unknown) =>
  cause instanceof Error ? cause.message : "Shopify didn't accept it.";

export const definitionsKey = (
  organizationId: string,
  storeId: string,
  ownerType: string
) => ["metafield-definitions", organizationId, storeId, ownerType];

/** Copies the selected definitions to another store, in a right drawer. */
export function CopyDrawer({
  onClose,
  open,
  ownerType,
  resourceLabel,
  selected,
  source,
  stores,
}: {
  /** `copied` is true once at least one definition was created. */
  onClose: (copied: boolean) => void;
  open: boolean;
  ownerType: string;
  resourceLabel: string;
  selected: readonly Definition[];
  source: Store;
  stores: readonly Store[];
}) {
  const copied = useRef(false);
  const close = () => {
    onClose(copied.current);
    copied.current = false;
  };
  return (
    <Sheet onOpenChange={(next) => (next ? null : close())} open={open}>
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-[min(560px,calc(100%-16px))]"
        side="right"
      >
        {open ? (
          <CopyForm
            onClose={close}
            onCopied={() => {
              copied.current = true;
            }}
            ownerType={ownerType}
            resourceLabel={resourceLabel}
            selected={selected}
            source={source}
            stores={stores}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function CopyForm({
  onClose,
  onCopied,
  ownerType,
  resourceLabel,
  selected,
  source,
  stores,
}: {
  onClose: () => void;
  onCopied: () => void;
  ownerType: string;
  resourceLabel: string;
  selected: readonly Definition[];
  source: Store;
  stores: readonly Store[];
}) {
  // The selection is fixed while the drawer is open.
  const [picked] = useState(selected);
  const [targetId, setTargetId] = useState("");
  const [phase, setPhase] = useState<"busy" | "done" | "idle">("idle");
  const [footer, setFooter] = useState<HTMLElement | null>(null);
  const destinations = stores.filter((store) => store.id !== source.id);
  const existing = useQueries({
    queries: destinations.map((store) => ({
      enabled: store.status === "CONNECTED",
      queryFn: () => listDefinitions(store.id, ownerType),
      queryKey: definitionsKey(store.organizationId, store.id, ownerType),
    })),
  });
  const keys = new Set(picked.map(definitionKey));
  const target = destinations.find((store) => store.id === targetId);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SheetHeader>
        <SheetTitle>Copy definitions to another store</SheetTitle>
        <SheetDescription>
          {picked.length} selected from {source.name} · {resourceLabel}
        </SheetDescription>
      </SheetHeader>
      <SheetBody>
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-2 p-0 text-[13px] font-medium">
            Destination store
          </legend>
          {destinations.length ? null : (
            <span className="text-wz-fg-4 text-[13px]">
              Connect another store to copy definitions to it.
            </span>
          )}
          {destinations.map((store, index) => {
            const query = existing[index];
            const connected = store.status === "CONNECTED";
            const chosen = store.id === targetId;
            let note = "Checking…";
            if (!connected) {
              note = "Reconnect this store first";
            } else if (query?.error) {
              note = "Couldn't check this store";
            } else if (query?.data) {
              const matches = query.data.filter((item) =>
                keys.has(definitionKey(item))
              ).length;
              note = matches
                ? `${plural(matches, "matching definition")} already there`
                : "No matching definitions";
            }
            return (
              <label
                className={cn(
                  "bg-wz-panel border-wz-border text-wz-fg has-focus-visible:ring-wz-accent flex cursor-pointer items-center gap-2.5 rounded-[10px] border px-3 py-2.5 has-focus-visible:ring-2 has-disabled:cursor-not-allowed has-disabled:opacity-50",
                  chosen &&
                    "border-[color-mix(in_srgb,var(--wz-accent)_55%,transparent)] bg-[color-mix(in_srgb,var(--wz-accent)_7%,transparent)]"
                )}
                key={store.id}
              >
                <input
                  checked={chosen}
                  className="sr-only"
                  disabled={!connected || phase === "busy"}
                  name="copy-destination"
                  onChange={() => {
                    setTargetId(store.id);
                    setPhase("idle");
                  }}
                  type="radio"
                  value={store.id}
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-4 flex-none rounded-full",
                    chosen
                      ? "shadow-[inset_0_0_0_5px_var(--wz-pri)]"
                      : "shadow-[inset_0_0_0_1px_var(--wz-faint)]"
                  )}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{store.name}</span>
                  <span className="text-wz-fg-4 text-[12px]">{note}</span>
                </span>
                <EnvPill environment={store.environment} short />
              </label>
            );
          })}
        </fieldset>
        {target ? (
          <CopyPreview
            footer={footer}
            key={target.id}
            onCopied={onCopied}
            ownerType={ownerType}
            phase={phase}
            selected={picked}
            setPhase={setPhase}
            source={source}
            target={target}
          />
        ) : null}
      </SheetBody>
      <SheetFooter>
        <Button
          disabled={phase === "busy"}
          onClick={onClose}
          type="button"
          variant="ghost"
        >
          {phase === "done" ? "Done" : "Cancel"}
        </Button>
        <span className="contents" ref={setFooter} />
      </SheetFooter>
    </div>
  );
}

interface Preview {
  definitions: CopyDefinition[];
  existing: Set<string>;
  metaError: string;
  sourceMeta: MetaobjectDefinition[];
  targetMeta: MetaobjectDefinition[];
}

async function loadPreview(
  sourceId: string,
  targetId: string,
  selected: readonly Definition[],
  ownerType: string
): Promise<Preview> {
  const [definitions, existing] = await Promise.all([
    loadCopyDefinitions(
      sourceId,
      selected.map((item) => item.id)
    ),
    listDefinitions(targetId, ownerType),
  ]);
  let sourceMeta: MetaobjectDefinition[] = [];
  let targetMeta: MetaobjectDefinition[] = [];
  let metaError = "";
  if (definitions.some((item) => needsMetaobject(item.type.name))) {
    try {
      [sourceMeta, targetMeta] = await Promise.all([
        listMetaobjects(sourceId),
        listMetaobjects(targetId),
      ]);
    } catch (cause) {
      metaError = errorText(cause);
    }
  }
  return {
    definitions,
    existing: new Set(existing.map(definitionKey)),
    metaError,
    sourceMeta,
    targetMeta,
  };
}

type Plan =
  | { kind: "exists" }
  | { kind: "blocked"; reason: string }
  | { kind: "needs-meta"; missing: string[] }
  | { input: ReturnType<typeof buildCopyInput>; kind: "ready" };

const safeKeys = (definition: CopyDefinition) => {
  try {
    return referenceKeys(definition);
  } catch {
    return [];
  }
};

function planFor(
  definition: CopyDefinition,
  data: Preview,
  mappings: Record<string, string>
): Plan {
  if (data.existing.has(definitionKey(definition))) {
    return { kind: "exists" };
  }
  const blocked = copyBlockReason(definition);
  if (blocked) {
    return { kind: "blocked", reason: blocked };
  }
  if (needsMetaobject(definition.type.name) && data.metaError) {
    return {
      kind: "blocked",
      reason: `Couldn't load metaobjects: ${data.metaError}`,
    };
  }
  const missing = safeKeys(definition).filter(
    (key) =>
      !(
        mappings[key] &&
        data.targetMeta.some((item) => item.id === mappings[key])
      )
  );
  if (missing.length) {
    return { kind: "needs-meta", missing };
  }
  try {
    return {
      input: buildCopyInput(definition, mappings, data.targetMeta),
      kind: "ready",
    };
  } catch (cause) {
    return { kind: "blocked", reason: errorText(cause) };
  }
}

const TONES = {
  accent: ["text-wz-fg", "bg-wz-accent"],
  amber: ["text-wz-amber-2", "bg-wz-amber"],
  dim: ["text-wz-fg-4", "bg-wz-dim"],
  green: ["text-wz-green-2", "bg-wz-green"],
  red: ["text-wz-red-3", "bg-wz-red"],
} as const;

const statusOf = (
  plan: Plan,
  result: string | undefined
): { text: string; tone: keyof typeof TONES } => {
  if (result === "Created") {
    return { text: "Created", tone: "green" };
  }
  if (result) {
    return { text: result, tone: "red" };
  }
  switch (plan.kind) {
    case "exists":
      return { text: "Already exists · skipped", tone: "dim" };
    case "blocked":
      return { text: plan.reason, tone: "red" };
    case "needs-meta":
      return { text: "Needs a metaobject", tone: "amber" };
    default:
      return { text: "Will be created", tone: "accent" };
  }
};

function CopyPreview({
  footer,
  onCopied,
  ownerType,
  phase,
  selected,
  setPhase,
  source,
  target,
}: {
  footer: HTMLElement | null;
  onCopied: () => void;
  ownerType: string;
  phase: "busy" | "done" | "idle";
  selected: readonly Definition[];
  setPhase: (phase: "busy" | "done" | "idle") => void;
  source: Store;
  target: Store;
}) {
  const client = useQueryClient();
  const query = useQuery({
    queryFn: () => loadPreview(source.id, target.id, selected, ownerType),
    queryKey: [
      "copy-metafields-preview",
      source.id,
      target.id,
      ownerType,
      selected.map((item) => item.id),
    ],
    refetchOnWindowFocus: false,
  });
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, string>>({});
  const lock = useRef(false);
  if (query.isPending) {
    return (
      <div className="bg-wz-panel border-wz-line-2 text-wz-fg-3 flex items-center gap-2.5 rounded-[10px] border p-3.5">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        Checking source and destination definitions…
      </div>
    );
  }
  if (query.error || !query.data) {
    return (
      <div
        className="text-wz-red-3 flex items-center gap-3 text-[13px]"
        role="alert"
      >
        Couldn't check the definitions: {errorText(query.error)}
        <Button
          disabled={query.isFetching}
          onClick={() => query.refetch()}
          type="button"
          variant="secondary"
        >
          Retry
        </Button>
      </div>
    );
  }
  const { data } = query;
  const mappings = {
    ...defaultMappings(data.sourceMeta, data.targetMeta),
    ...overrides,
  };
  const plans = data.definitions.map((definition) => ({
    definition,
    plan: planFor(definition, data, mappings),
  }));
  const ready = plans.filter(
    (item) =>
      item.plan.kind === "ready" && results[item.definition.id] !== "Created"
  );
  const asksForMeta = plans.some(
    (item) =>
      item.plan.kind === "needs-meta" || safeKeys(item.definition).length
  );

  const copy = async () => {
    if (lock.current || !ready.length) {
      return;
    }
    lock.current = true;
    setPhase("busy");
    let failed = 0;
    let created = 0;
    try {
      // Check again right before writing, in case someone added one meanwhile.
      const now = new Set(
        (await listDefinitions(target.id, ownerType)).map(definitionKey)
      );
      for (const { definition, plan } of ready) {
        if (plan.kind !== "ready") {
          continue;
        }
        if (now.has(definitionKey(definition))) {
          setResults((current) => ({
            ...current,
            [definition.id]: "Already exists · skipped",
          }));
          continue;
        }
        try {
          await runMutation(target.id, CREATE, { definition: plan.input });
          created += 1;
          now.add(definitionKey(definition));
          setResults((current) => ({ ...current, [definition.id]: "Created" }));
        } catch (cause) {
          failed += 1;
          setResults((current) => ({
            ...current,
            [definition.id]: errorText(cause),
          }));
        }
      }
      if (failed) {
        toast.error(
          `Couldn't copy ${plural(failed, "definition")} to ${target.name}`,
          { description: "Each row says why. Fix it and copy again." }
        );
      }
    } catch (cause) {
      toast.error(`Couldn't copy to ${target.name}`, {
        description: errorText(cause),
      });
    }
    if (created) {
      onCopied();
    }
    await Promise.all([
      client.invalidateQueries({
        queryKey: definitionsKey(source.organizationId, target.id, ownerType),
      }),
      client.invalidateQueries({ queryKey: resourceCountsKey(target.id) }),
    ]);
    lock.current = false;
    setPhase("done");
  };

  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-medium">
        {phase === "done"
          ? `Copied to ${target.name}`
          : `What happens on ${target.name}`}
      </span>
      {asksForMeta && phase !== "done" ? (
        <span className="text-wz-fg-4 -mt-0.5 text-[12.5px]">
          Metaobject references point to a type on the destination store. Choose
          which one each field uses.
        </span>
      ) : null}
      <div className="bg-wz-panel border-wz-line-2 overflow-hidden rounded-[12px] border">
        {plans.map(({ definition, plan }, index) => {
          const status = statusOf(plan, results[definition.id]);
          const [fg, dot] = TONES[status.tone];
          const keys =
            plan.kind === "needs-meta" || plan.kind === "ready"
              ? safeKeys(definition)
              : [];
          const showSelects = keys.length > 0 && phase !== "done";
          return (
            <div
              className={cn(
                "grid items-center gap-4 px-3.5 py-3",
                showSelects ? "grid-cols-[minmax(0,1fr)_196px]" : "grid-cols-1",
                index > 0 && "border-wz-line-1 border-t"
              )}
              key={definition.id}
            >
              <span className="flex min-w-0 flex-col gap-[3px]">
                <span className="truncate font-medium">{definition.name}</span>
                <span className="text-wz-fg-4 truncate font-mono text-[12px]">
                  {definitionKey(definition)} ·{" "}
                  {typeLabel(definition.type.name)}
                </span>
                <span
                  aria-live="polite"
                  className={cn(
                    "mt-[3px] flex items-center gap-[7px] text-[12.5px]",
                    fg
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn("size-[7px] flex-none rounded-full", dot)}
                  />
                  {status.text}
                </span>
              </span>
              {showSelects ? (
                <span className="flex flex-col gap-1.5">
                  {keys.map((key) => {
                    const sourceType =
                      data.sourceMeta.find(
                        (item) => item.id === key || item.type === key
                      )?.name ?? key;
                    return (
                      <select
                        aria-invalid={!mappings[key]}
                        aria-label={
                          keys.length === 1
                            ? `Destination metaobject for ${definition.name}`
                            : `Destination for ${sourceType} in ${definition.name}`
                        }
                        className={cn(NATIVE_SELECT, "h-8 text-[12.5px]")}
                        disabled={phase === "busy"}
                        key={key}
                        onChange={(event) =>
                          setOverrides((current) => ({
                            ...current,
                            [key]: event.target.value,
                          }))
                        }
                        value={mappings[key] ?? ""}
                      >
                        <option value="">Choose a metaobject…</option>
                        {data.targetMeta.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    );
                  })}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      {footer && (phase === "busy" || ready.length > 0)
        ? createPortal(
            <RunButton
              busy={phase === "busy"}
              count={ready.length}
              onRun={copy}
            />,
            footer
          )
        : null}
    </div>
  );
}

/** "Copy N definitions", placed in the drawer footer. */
function RunButton({
  busy,
  count,
  onRun,
}: {
  busy: boolean;
  count: number;
  onRun: () => void;
}) {
  return (
    <Button
      aria-busy={busy}
      className="min-w-[150px]"
      disabled={busy}
      onClick={onRun}
      type="button"
    >
      {busy ? (
        <span className="wz-swap gap-1.5">
          <LoaderCircle aria-hidden="true" className="animate-spin" />
          Copying…
        </span>
      ) : (
        <span className="wz-swap">Copy {plural(count, "definition")}</span>
      )}
    </Button>
  );
}
