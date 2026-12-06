import type { FlowDefinition } from "@repo/flows/definition";

type FlowNode = FlowDefinition["nodes"][number];

/**
 * The steps in the order items flow through them: breadth-first from the
 * trigger, siblings left to right as they sit on the canvas. Steps that
 * nothing reaches come last.
 */
export const orderSteps = (definition: FlowDefinition): FlowNode[] => {
  const byId = new Map(definition.nodes.map((node) => [node.id, node]));
  const targets = new Set(definition.edges.map(({ target }) => target));
  const queue = definition.nodes
    .filter((node) => !targets.has(node.id))
    .sort((a, b) => a.position.x - b.position.x);
  const seen = new Set<string>();
  const ordered: FlowNode[] = [];
  while (queue.length > 0) {
    const node = queue.shift();
    if (!node || seen.has(node.id)) {
      continue;
    }
    seen.add(node.id);
    ordered.push(node);
    const next = definition.edges
      .filter(({ source }) => source === node.id)
      .map(({ target }) => byId.get(target))
      .filter((target): target is FlowNode => Boolean(target))
      .sort((a, b) => a.position.y - b.position.y);
    queue.push(...next);
  }
  return [...ordered, ...definition.nodes.filter(({ id }) => !seen.has(id))];
};

/** Adds every node's item counts together. */
export const totalCounts = (
  nodes: Record<string, { counts: Record<string, number> }>
) => {
  const totals: Record<string, number> = {};
  for (const { counts } of Object.values(nodes)) {
    for (const [status, count] of Object.entries(counts)) {
      totals[status] = (totals[status] ?? 0) + count;
    }
  }
  return totals;
};

export const sumOf = (counts: Record<string, number>) =>
  Object.values(counts).reduce((sum, count) => sum + count, 0);

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const orderOf = (value: unknown) => asRecord(asRecord(value)?.order);

/** Ids the app makes (uploaded files, records): no use as an item's name. */
const GENERATED_ID = /^(c[a-z0-9]{20,}|gid:\/\/.+)$/;

/** The spreadsheet row an item came from, when Parse CSV recorded one. */
export const itemRow = (item: { input: unknown }) => {
  const row = asRecord(item.input)?.$row;
  return typeof row === "number" ? row : null;
};

/**
 * What to call an item: its order's name, else its first readable value,
 * else its spreadsheet row. The item a run starts with is "Run input".
 */
export const itemTitle = (item: {
  input: unknown;
  itemKey: string;
  output: unknown;
}): string => {
  const order = orderOf(item.output) ?? orderOf(item.input);
  if (typeof order?.name === "string") {
    return order.name;
  }
  const input = asRecord(item.input);
  for (const [key, value] of Object.entries(input ?? {})) {
    if (
      !key.startsWith("$") &&
      typeof value === "string" &&
      value.trim() &&
      !GENERATED_ID.test(value)
    ) {
      return value.length > 32 ? `${value.slice(0, 32)}…` : value;
    }
  }
  const row = itemRow(item);
  if (row !== null) {
    return `Row ${row}`;
  }
  return item.itemKey === "0" ? "Run input" : `Item ${item.itemKey}`;
};

const ADMIN_PATHS: Record<string, string> = {
  Customer: "customers",
  DraftOrder: "draft_orders",
  Order: "orders",
  Product: "products",
};
const GID = /^gid:\/\/shopify\/(\w+)\/(\d+)$/;

/** The Shopify admin page of the item's order, or null without one. */
export const adminUrl = (
  item: { input: unknown; output: unknown },
  shopDomain: string
): string | null => {
  const order = orderOf(item.output) ?? orderOf(item.input);
  const match = typeof order?.id === "string" ? GID.exec(order.id) : null;
  const path = match ? ADMIN_PATHS[match[1] ?? ""] : undefined;
  if (!(match && path)) {
    return null;
  }
  const store = shopDomain.replace(".myshopify.com", "");
  return `https://admin.shopify.com/store/${store}/${path}/${match[2]}`;
};

export const errorText = (error: unknown): string | null => {
  const record = asRecord(error);
  if (record && "message" in record) {
    return String(record.message);
  }
  return typeof error === "string" ? error : null;
};

/** What a step did, from its item counts and what it sent on. */
export interface StepSummary {
  counts: Record<string, number>;
  emitted: Record<string, number>;
  step: { status: string } | null;
}

/** One part of a step's bar: a share of its items in one colour. */
export interface StepBar {
  colour: string;
  count: number;
  key: string;
}

const formatCount = (value: number) => value.toLocaleString("en-US");

const sentOf = (summary: StepSummary) => {
  const handles = Object.entries(summary.emitted).filter(([, n]) => n > 0);
  return { handles, sent: sumOf(summary.emitted) };
};

/**
 * The step's bar: succeeded items green, failed red, unknown amber, items
 * a filter dropped grey and items still waiting in the accent colour.
 */
export const stepBars = (summary: StepSummary | undefined): StepBar[] => {
  if (!summary) {
    return [];
  }
  const { counts } = summary;
  const succeeded = counts.SUCCEEDED ?? 0;
  const { handles, sent } = sentOf(summary);
  const dropped =
    handles.length <= 1 && sent < succeeded ? succeeded - sent : 0;
  return [
    { colour: "var(--wz-green)", count: succeeded - dropped, key: "ok" },
    { colour: "var(--wz-red)", count: counts.FAILED ?? 0, key: "failed" },
    { colour: "var(--wz-amber)", count: counts.UNKNOWN ?? 0, key: "unknown" },
    { colour: "var(--wz-border-3)", count: dropped, key: "dropped" },
    {
      colour: "var(--wz-accent)",
      count: (counts.PENDING ?? 0) + (counts.IN_PROGRESS ?? 0),
      key: "waiting",
    },
  ].filter(({ count }) => count > 0);
};

/**
 * The line under a step's bar: "40 true · 12 false", "52 kept · 288
 * dropped", "1 in → 6 out" or "28 succeeded · 12 failed".
 */
export const stepNote = (summary: StepSummary | undefined): string => {
  const counts = summary?.counts ?? {};
  if (!summary || sumOf(counts) === 0) {
    return "Skipped — no items arrived";
  }
  const succeeded = counts.SUCCEEDED ?? 0;
  const { handles, sent } = sentOf(summary);
  const parts: string[] = [];
  if (handles.length > 1) {
    parts.push(
      handles.map(([handle, n]) => `${formatCount(n)} ${handle}`).join(" · ")
    );
  } else if (succeeded > 0 && sent < succeeded) {
    parts.push(
      `${formatCount(sent)} kept · ${formatCount(succeeded - sent)} dropped`
    );
  } else if (succeeded > 0 && sent > succeeded) {
    parts.push(`${formatCount(succeeded)} in → ${formatCount(sent)} out`);
  } else if (succeeded > 0) {
    parts.push(`${formatCount(succeeded)} succeeded`);
  }
  const extra: [string, number][] = [
    ["failed", counts.FAILED ?? 0],
    ["unknown", counts.UNKNOWN ?? 0],
    ["waiting", (counts.PENDING ?? 0) + (counts.IN_PROGRESS ?? 0)],
  ];
  for (const [label, n] of extra) {
    if (n > 0) {
      parts.push(`${formatCount(n)} ${label}`);
    }
  }
  return parts.join(" · ");
};
