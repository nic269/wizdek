import {
  Box,
  Boxes,
  Braces,
  CalendarClock,
  cn,
  FileSpreadsheet,
  Filter,
  GitFork,
  PackageSearch,
  PencilLine,
  Play,
  Split,
  Tag,
  Webhook,
} from "@repo/design-system";
import type { CSSProperties, ReactNode } from "react";

export type NodeCategory = "trigger" | "data" | "logic" | "action" | "function";

/** What a step is called above its name on the canvas. */
export const CATEGORY_LABELS: Record<NodeCategory, string> = {
  action: "Shopify",
  data: "Data",
  function: "Function action",
  logic: "Logic",
  trigger: "Trigger",
};

/** Palette group titles, in palette order. */
export const CATEGORY_GROUPS: { id: NodeCategory; label: string }[] = [
  { id: "trigger", label: "Triggers" },
  { id: "data", label: "Data" },
  { id: "logic", label: "Logic" },
  { id: "action", label: "Shopify actions" },
  { id: "function", label: "Function actions" },
];

const NODE_ICONS: Record<string, ReactNode> = {
  "data.parseCsv": <FileSpreadsheet />,
  "data.setFields": <PencilLine />,
  "function.action": <Braces />,
  "logic.filter": <Filter />,
  "logic.if": <Split />,
  "logic.switch": <GitFork />,
  "shopify.addTags": <Tag />,
  "shopify.bulkMutation": <Boxes />,
  "shopify.findOrder": <PackageSearch />,
  "shopify.graphql": <Braces />,
  "trigger.manual": <Play />,
  "trigger.schedule": <CalendarClock />,
  "trigger.webhook": <Webhook />,
};

export const nodeIcon = (nodeType: string) => NODE_ICONS[nodeType] ?? <Box />;

const SPEC_CATEGORIES = new Set(["trigger", "data", "logic", "action"]);

/**
 * The colour group of a step. Function actions are actions to the engine but
 * get their own group, as in the palette.
 */
export const asCategory = (
  category: string | undefined,
  nodeType?: string
): NodeCategory => {
  if (nodeType === "function.action") {
    return "function";
  }
  return category && SPEC_CATEGORIES.has(category)
    ? (category as NodeCategory)
    : "action";
};

/** The accent of each group: `[ink, tint strength]`. */
const CATEGORY_COLORS: Record<NodeCategory, [string, number]> = {
  action: ["green", 12],
  data: ["cyan", 12],
  function: ["violet", 13],
  logic: ["amber", 12],
  trigger: ["accent", 14],
};

/** CSS variables for a group: `--cat` (ink) and `--cat-tint` (tile). */
export const categoryStyle = (category: NodeCategory): CSSProperties => {
  const [hue, strength] = CATEGORY_COLORS[category];
  return {
    "--cat": `var(--wz-${hue}-${hue === "accent" ? 3 : 2})`,
    "--cat-tint": `color-mix(in srgb, var(--wz-${hue}) ${strength}%, transparent)`,
  } as CSSProperties;
};

const chipRadius = (size: number) => {
  if (size >= 30) {
    return 8;
  }
  return size >= 26 ? 7 : 6;
};

/** A step's icon on its category tint. */
export const CategoryChip = ({
  category,
  className,
  nodeType,
  size = 30,
}: {
  category: NodeCategory;
  className?: string | undefined;
  nodeType: string;
  size?: number;
}) => (
  <span
    aria-hidden="true"
    className={cn(
      "grid shrink-0 place-items-center bg-(--cat-tint) text-(--cat)",
      className
    )}
    style={{
      ...categoryStyle(category),
      borderRadius: chipRadius(size),
      height: size,
      width: size,
    }}
  >
    <span
      className="grid place-items-center"
      style={{ height: size / 2, width: size / 2 }}
    >
      <span className="contents [&_svg]:size-full">{nodeIcon(nodeType)}</span>
    </span>
  </span>
);

export { triggerName } from "./trigger-names";
