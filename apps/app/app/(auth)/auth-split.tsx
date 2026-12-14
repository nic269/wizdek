import {
  BrandLogo,
  cn,
  Database,
  Split,
  Tag,
  TriangleAlert,
  Workflow,
  X,
} from "@repo/design-system";
import type { ComponentType, ReactNode } from "react";

interface IllustrationNode {
  delay: string;
  dot: string;
  dotClass?: string;
  edge: string;
  fg: string;
  icon: ComponentType<{ className?: string }>;
  meta: string;
  name: string;
  tile: string;
  x: number;
  y: number;
}

/** A small flow, as an illustration of what the product runs. */
const NODES: readonly IllustrationNode[] = [
  {
    delay: "0s",
    dot: "var(--wz-green)",
    edge: "var(--wz-accent-tint-2)",
    fg: "var(--wz-accent-3)",
    icon: Workflow,
    meta: "Trigger · Shopify",
    name: "Order created",
    tile: "color-mix(in srgb, var(--wz-accent) 14%, transparent)",
    x: 175,
    y: 2,
  },
  {
    delay: ".15s",
    dot: "var(--wz-accent)",
    dotClass: "wz-pulse",
    edge: "var(--wz-active)",
    fg: "var(--wz-cyan-2)",
    icon: Database,
    meta: "SQL · Postgres",
    name: "Customer spend",
    tile: "color-mix(in srgb, var(--wz-cyan) 12%, transparent)",
    x: 175,
    y: 116,
  },
  {
    delay: ".3s",
    dot: "var(--wz-dim)",
    edge: "var(--wz-active)",
    fg: "var(--wz-fg-2)",
    icon: Split,
    meta: "If",
    name: "Spend over 5,000",
    tile: "var(--wz-raised)",
    x: 175,
    y: 230,
  },
  {
    delay: ".45s",
    dot: "var(--wz-dim)",
    edge: "var(--wz-active)",
    fg: "var(--wz-green-2)",
    icon: Tag,
    meta: "Shopify · tagsAdd",
    name: "Add tag vip-gold",
    tile: "color-mix(in srgb, var(--wz-green) 12%, transparent)",
    x: 35,
    y: 344,
  },
  {
    delay: ".6s",
    dot: "var(--wz-dim)",
    edge: "var(--wz-active)",
    fg: "var(--wz-fg-4)",
    icon: X,
    meta: "No changes",
    name: "Stop",
    tile: "var(--wz-raised)",
    x: 315,
    y: 344,
  },
];

const PILLS = [
  { dot: "var(--wz-green)", label: "Stores connected" },
  { dot: "var(--wz-accent)", label: "Flow running" },
  { dot: "var(--wz-green)", label: "OMS reachable" },
] as const;

const Illustration = () => (
  <aside
    aria-hidden="true"
    className="border-wz-line-1 relative m-2 hidden min-w-0 flex-1 overflow-hidden rounded-[16px] border lg:block"
    style={{
      background:
        "radial-gradient(ellipse 70% 55% at 60% 35%, color-mix(in srgb, var(--wz-accent) 10%, transparent), transparent 70%), var(--wz-inset)",
    }}
  >
    <div
      className="absolute inset-0"
      style={{
        backgroundImage:
          "radial-gradient(var(--wz-active) 1px, transparent 1px)",
        backgroundSize: "22px 22px",
        maskImage: "linear-gradient(to bottom, #000 40%, transparent)",
      }}
    />
    <div className="absolute top-[46%] left-1/2 h-[430px] w-[560px] -translate-x-1/2 -translate-y-1/2">
      <svg
        aria-hidden="true"
        className="absolute inset-0"
        fill="none"
        height="430"
        viewBox="0 0 560 430"
        width="560"
      >
        <g stroke="var(--wz-border-2)" strokeWidth="1.5">
          <path d="M280 58v58" />
          <path d="M280 172v58" />
          <path d="M280 286c0 30-140 20-140 58" />
          <path d="M280 286c0 30 140 20 140 58" />
        </g>
        <g
          fill="var(--wz-fg-4)"
          fontFamily="Geist Mono, ui-monospace, monospace"
          fontSize="11"
        >
          <text x="176" y="318">
            true
          </text>
          <text x="352" y="318">
            false
          </text>
        </g>
        <circle fill="var(--wz-accent-2)" r="3.5">
          <animateMotion
            dur="3.2s"
            path="M280 58v58 M280 172v58"
            repeatCount="indefinite"
          />
        </circle>
      </svg>
      {NODES.map((node) => (
        <div
          className="wz-up bg-wz-subtle absolute flex w-[210px] items-center gap-2.5 rounded-[12px] border px-3 py-2.5 shadow-[0_10px_30px_color-mix(in_srgb,var(--wz-shadow)_35%,transparent)]"
          key={node.name}
          style={{
            animationDelay: node.delay,
            borderColor: node.edge,
            left: node.x,
            top: node.y,
          }}
        >
          <span
            className="grid size-7 flex-none place-items-center rounded-[8px]"
            style={{ background: node.tile, color: node.fg }}
          >
            <node.icon className="size-[15px]" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[13px] font-medium">{node.name}</span>
            <span className="text-wz-fg-4 text-[11.5px]">{node.meta}</span>
          </span>
          <span
            className={cn("size-[7px] rounded-full", node.dotClass)}
            style={{ background: node.dot }}
          />
        </div>
      ))}
    </div>
    <div className="absolute top-7 right-7 flex flex-col items-end gap-2">
      {PILLS.map((pill) => (
        <span
          className="border-wz-active text-wz-fg-2 inline-flex h-7 items-center gap-2 rounded-full border bg-[color-mix(in_srgb,var(--wz-subtle)_90%,transparent)] px-2.5 text-[12px]"
          key={pill.label}
        >
          <span
            className="size-1.5 rounded-full"
            style={{ background: pill.dot }}
          />
          {pill.label}
        </span>
      ))}
    </div>
    <div className="absolute right-10 bottom-9 left-10 flex max-w-[480px] flex-col gap-2">
      <p className="m-0 text-[20px] font-semibold tracking-[-0.01em]">
        Every store, flow and database in one workspace.
      </p>
      <p className="text-wz-fg-3 m-0">
        Query Shopify, run automation and manage OMS data with an audit trail
        for every change.
      </p>
    </div>
  </aside>
);

/**
 * The auth pages: a form column with the brand and a footer, beside a panel
 * that shows what the product runs.
 */
export function AuthSplit({ children }: { children: ReactNode }) {
  return (
    <div className="bg-wz-bg text-wz-fg flex min-h-screen text-sm leading-[1.45]">
      <div className="flex w-full flex-none flex-col px-6 py-7 sm:px-10 lg:w-[560px]">
        <div className="flex items-center gap-2.5">
          <BrandLogo className="text-wz-pri" height={20} label="wizloft" />
          <span className="text-wz-fg-3 bg-wz-raised inline-flex h-5 items-center rounded-full px-[7px] text-[11px] font-medium">
            Wizdek
          </span>
        </div>
        <main className="flex flex-1 items-center py-10">
          <div className="mx-auto flex w-full max-w-[380px] flex-col gap-[22px]">
            {children}
          </div>
        </main>
        <footer className="text-wz-dim text-[12px]">
          © {new Date().getFullYear()} Wizloft
        </footer>
      </div>
      <Illustration />
    </div>
  );
}

/** The 24px title and one sentence at the top of each auth screen. */
export const AuthHeading = ({
  children,
  title,
}: {
  children?: ReactNode;
  title: string;
}) => (
  <div className="flex flex-col gap-2">
    <h1 className="m-0 text-[24px] leading-[1.2] font-semibold tracking-[-0.02em] max-sm:text-[26px]">
      {title}
    </h1>
    {children ? (
      <p className="text-wz-fg-3 [&_strong]:text-wz-fg m-0 [&_strong]:font-medium">
        {children}
      </p>
    ) : null}
  </div>
);

const ICON_TONES = {
  amber:
    "border-[color-mix(in_srgb,var(--wz-amber)_25%,transparent)] bg-[color-mix(in_srgb,var(--wz-amber)_10%,transparent)] text-wz-amber-2",
  green:
    "border-[color-mix(in_srgb,var(--wz-green)_25%,transparent)] bg-[color-mix(in_srgb,var(--wz-green)_10%,transparent)] text-wz-green-2",
  neutral: "border-wz-border bg-wz-raised text-wz-fg",
  red: "border-[color-mix(in_srgb,var(--wz-red)_25%,transparent)] bg-[color-mix(in_srgb,var(--wz-red)_8%,transparent)] text-wz-red-2",
} as const;

/** A 44px icon tile above a confirmation heading. */
export const AuthIcon = ({
  children,
  tone,
}: {
  children: ReactNode;
  tone: keyof typeof ICON_TONES;
}) => (
  <span
    className={cn(
      "grid size-11 place-items-center rounded-[12px] border [&_svg]:size-5 [&_svg]:stroke-[1.75]",
      ICON_TONES[tone]
    )}
  >
    {children}
  </span>
);

/** The red notice an auth form shows above its fields when something fails. */
export const AuthAlert = ({ children }: { children: ReactNode }) => (
  <div
    className="wz-up text-wz-red-5 flex gap-2 rounded-[10px] border border-[color-mix(in_srgb,var(--wz-red)_25%,transparent)] bg-[color-mix(in_srgb,var(--wz-red)_8%,transparent)] px-3 py-2.5 text-[13px]"
    role="alert"
  >
    <TriangleAlert
      aria-hidden="true"
      className="text-wz-red-2 mt-0.5 size-[15px] flex-none stroke-[1.75]"
    />
    <span>{children}</span>
  </div>
);

/** A notice in the board's amber, for an account mismatch and the like. */
export const AuthWarning = ({ children }: { children: ReactNode }) => (
  <div className="text-wz-amber-2 flex gap-2 rounded-[10px] border border-[color-mix(in_srgb,var(--wz-amber)_25%,transparent)] bg-[color-mix(in_srgb,var(--wz-amber)_8%,transparent)] px-3 py-2.5 text-[13px]">
    <TriangleAlert
      aria-hidden="true"
      className="mt-0.5 size-[15px] flex-none stroke-[1.75]"
    />
    <span>{children}</span>
  </div>
);
