"use client";

import {
  QueryEditor,
  useGraphiQL,
  useGraphiQLActions,
  VariableEditor,
} from "@graphiql/react";
import {
  Bookmark,
  BookOpen,
  Button,
  Check,
  CircleX,
  Copy,
  cn,
  Dock,
  DockSeparator,
  History,
  Input,
  ListTree,
  LoaderCircle,
  Merge,
  Play,
  Plus,
  TriangleAlert,
  Variable,
  WandSparkles,
  X,
} from "@repo/design-system";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import type { PanelId } from "./console-panel";
import { type OperationKind, operationOf } from "./operation-kind";

const KIND_CLASSES: Record<OperationKind, string> = {
  mutation:
    "text-wz-amber-2 bg-[color-mix(in_srgb,var(--wz-amber)_14%,transparent)]",
  query:
    "text-wz-accent-3 bg-[color-mix(in_srgb,var(--wz-accent)_16%,transparent)]",
  subscription:
    "text-wz-accent-3 bg-[color-mix(in_srgb,var(--wz-accent)_16%,transparent)]",
};

export const KindTag = ({ kind }: { kind: OperationKind }) => (
  <span
    className={cn(
      "rounded-[4px] px-1 font-mono text-[10px] leading-[15px] font-semibold",
      KIND_CLASSES[kind]
    )}
  >
    {kind === "mutation" ? "M" : "Q"}
  </span>
);

/** The open documents, as editor tabs with a kind tag and a close button. */
function DocumentTabs() {
  const tabs = useGraphiQL((state) => state.tabs);
  const active = useGraphiQL((state) => state.activeTabIndex);
  const { addTab, changeTab, closeTab } = useGraphiQLActions();
  return (
    <div
      aria-label="Open queries"
      className="border-wz-line-1 flex h-10 flex-none items-stretch gap-0.5 overflow-x-auto border-b px-2"
      role="tablist"
    >
      {tabs.map((tab, index) => {
        const operation = operationOf(tab.query ?? "", tab.operationName);
        const name = operation.name ?? "Untitled";
        const selected = index === active;
        return (
          <div
            className={cn(
              "group/tab flex items-center",
              selected
                ? "text-wz-fg shadow-[inset_0_-2px_0_var(--wz-accent)]"
                : "text-wz-fg-4 hover:text-wz-fg"
            )}
            key={tab.id}
          >
            <button
              aria-selected={selected}
              className="inline-flex h-full items-center gap-2 border-0 bg-transparent pr-1 pl-3 font-mono text-[12.5px] whitespace-nowrap text-inherit outline-none"
              onClick={() => changeTab(index)}
              role="tab"
              type="button"
            >
              <KindTag kind={operation.kind} />
              {name}
            </button>
            {tabs.length > 1 ? (
              <button
                aria-label={`Close ${name}`}
                className="text-wz-fg-4 hover:bg-wz-active hover:text-wz-fg focus-visible:ring-wz-accent mr-1 grid size-[22px] place-items-center rounded-[5px] border-0 bg-transparent opacity-0 outline-none group-hover/tab:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 [@media(hover:none)]:opacity-100"
                onClick={() => closeTab(index)}
                type="button"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            ) : null}
          </div>
        );
      })}
      <button
        aria-label="New tab"
        className="wz-tipb text-wz-fg-4 hover:text-wz-fg relative grid w-8 place-items-center border-0 bg-transparent outline-none"
        onClick={addTab}
        type="button"
      >
        <Plus aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

export type RunPhase =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "ok"; time: string }
  | { errors: number; kind: "error" };

function RunButton({
  danger,
  onRun,
  phase,
}: {
  danger: boolean;
  onRun: () => void;
  phase: RunPhase;
}) {
  let content: ReactNode;
  if (phase.kind === "running") {
    content = (
      <>
        <LoaderCircle aria-hidden="true" className="animate-spin" />
        Running…
      </>
    );
  } else if (phase.kind === "ok") {
    content = (
      <>
        <Check aria-hidden="true" />
        {phase.time}
      </>
    );
  } else if (phase.kind === "error") {
    content = (
      <>
        <CircleX aria-hidden="true" />
        {phase.errors === 1 ? "1 error" : `${phase.errors} errors`}
      </>
    );
  } else {
    content = (
      <>
        <Play aria-hidden="true" />
        {danger ? "Run on PROD" : "Run"}
        <kbd
          className={cn(
            "rounded-[4px] px-[5px] font-[inherit] text-[11px] max-sm:hidden",
            danger
              ? "text-white/75 shadow-[inset_0_0_0_1px_rgba(255,255,255,.3)]"
              : "text-wz-dim shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--wz-shadow)_15%,transparent)]"
          )}
        >
          ⌘↵
        </kbd>
      </>
    );
  }
  return (
    <Button
      aria-busy={phase.kind === "running"}
      className="mr-0.5 h-[34px] min-w-32 rounded-[10px] pr-2.5 pl-3 [&_svg]:size-4"
      onClick={() => {
        if (phase.kind === "idle") {
          onRun();
        }
      }}
      variant={danger ? "danger" : "default"}
    >
      <span className="wz-swap gap-2" key={phase.kind}>
        {content}
      </span>
    </Button>
  );
}

/** A dock icon that shows a green check for a moment after it worked. */
function ToolButton({
  className,
  done,
  icon: Icon,
  label,
  onClick,
  pressed,
  shortLabel,
}: {
  className?: string;
  done?: boolean;
  icon: typeof Check;
  label: string;
  onClick: () => void;
  pressed?: boolean | undefined;
  /** The word under the icon with touch, where there are no tooltips. */
  shortLabel: string;
}) {
  const Shown = done ? Check : Icon;
  return (
    <button
      aria-label={label}
      aria-pressed={pressed}
      className={cn(
        "wz-dk wz-tip [&_svg]:size-[18px] [&_svg]:stroke-[1.75]",
        done && "text-wz-green-2",
        className
      )}
      onClick={onClick}
      type="button"
    >
      <span className="wz-swap" key={String(done)}>
        <Shown aria-hidden="true" />
      </span>
      <span aria-hidden="true" className="wz-dk-label">
        {shortLabel}
      </span>
      {pressed ? (
        <span
          aria-hidden="true"
          className="bg-wz-accent-2 absolute bottom-px left-1/2 -ml-0.5 size-1 rounded-full"
        />
      ) : null}
    </button>
  );
}

/** Escape closes the popover above the dock, wherever focus is. */
const useEscape = (onEscape: () => void) => {
  const latest = useRef(onEscape);
  useEffect(() => {
    latest.current = onEscape;
  }, [onEscape]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        latest.current();
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
};

const POPUP =
  "wz-up bg-wz-surface border-wz-border flex max-w-full flex-col gap-3 rounded-[14px] border shadow-[0_18px_44px_color-mix(in_srgb,var(--wz-shadow)_55%,transparent)]";

function SavePopover({
  onCancel,
  onSave,
  organizationName,
}: {
  onCancel: () => void;
  onSave: (name: string) => Promise<boolean>;
  organizationName: string;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  useEscape(onCancel);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || busy) {
      return;
    }
    setBusy(true);
    const saved = await onSave(name.trim());
    setBusy(false);
    if (saved) {
      setName("");
    }
  };
  return (
    <form
      aria-labelledby="save-query-title"
      className={cn(POPUP, "w-[340px] p-3.5")}
      onSubmit={submit}
      role="dialog"
    >
      <div className="flex flex-col gap-0.5">
        <span className="font-semibold" id="save-query-title">
          Save query
        </span>
        <span className="text-wz-fg-3 text-[13px]">
          Everyone in {organizationName} can open it from Saved queries.
        </span>
      </div>
      <Input
        aria-label="Name the current query"
        autoFocus
        className="h-[34px]"
        disabled={busy}
        maxLength={120}
        onChange={(event) => setName(event.target.value)}
        placeholder="Name the current query"
        value={name}
      />
      <div className="flex justify-end gap-2">
        <Button
          className="h-8 px-3"
          onClick={onCancel}
          type="button"
          variant="secondary"
        >
          Cancel
        </Button>
        <Button
          aria-busy={busy}
          aria-disabled={!name.trim()}
          className="h-8 px-3.5 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          type="submit"
        >
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

function MutationConfirm({
  onAnswer,
  operationName,
  storeName,
}: {
  onAnswer: (confirmed: boolean) => void;
  operationName: string | null;
  storeName: string;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancel.current?.focus();
  }, []);
  useEscape(() => onAnswer(false));
  return (
    <div
      aria-labelledby="confirm-run-title"
      className={cn(
        POPUP,
        "w-[420px] border-[color-mix(in_srgb,var(--wz-red)_40%,transparent)] p-4"
      )}
      role="alertdialog"
    >
      <div className="flex gap-2.5">
        <TriangleAlert
          aria-hidden="true"
          className="text-wz-red-2 mt-0.5 size-[18px] flex-none"
        />
        <div className="flex flex-col gap-0.5">
          <span className="font-semibold" id="confirm-run-title">
            Run mutation on production?
          </span>
          <span className="text-wz-fg-3 text-[13px]">
            {operationName ?? "This mutation"} will write to {storeName}. This
            can't be undone from Wizdek.
          </span>
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button
          className="h-8 px-3"
          onClick={() => onAnswer(false)}
          ref={cancel}
          variant="secondary"
        >
          Cancel
        </Button>
        <Button
          className="h-8 px-3"
          onClick={() => onAnswer(true)}
          variant="danger"
        >
          Run on {storeName}
        </Button>
      </div>
    </div>
  );
}

const useDone = () => {
  const [done, setDone] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    []
  );
  return {
    done,
    flash: (id: string) => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
      setDone(id);
      timer.current = setTimeout(() => setDone(null), 1400);
    },
  };
};

/** The query column: tabs, the editor, variables, and the floating tools. */
export function QueryEditorPane({
  confirming,
  danger,
  onAnswerConfirm,
  onPanel,
  onRun,
  onSave,
  onVariablesOpenChange,
  organizationName,
  panel,
  phase,
  phonePane,
  storeName,
  variablesOpen,
}: {
  confirming: { operationName: string | null } | null;
  danger: boolean;
  onAnswerConfirm: (confirmed: boolean) => void;
  onPanel: (panel: PanelId | null) => void;
  onRun: () => void;
  onSave: (name: string) => Promise<boolean>;
  onVariablesOpenChange: (open: boolean) => void;
  organizationName: string;
  panel: PanelId | null;
  phase: RunPhase;
  /** On phones, which pane shows; elsewhere null. */
  phonePane: "query" | "response" | "variables" | null;
  storeName: string;
  variablesOpen: boolean;
}) {
  const { copyQuery, mergeQuery, prettifyEditors } = useGraphiQLActions();
  const [saveOpen, setSaveOpen] = useState(false);
  const { done, flash } = useDone();
  const panelTool = (id: PanelId, label: string, icon: typeof Check) => (
    <ToolButton
      className="max-sm:hidden!"
      icon={icon}
      label={label}
      onClick={() => onPanel(panel === id ? null : id)}
      pressed={panel === id}
      shortLabel={label}
    />
  );
  // Phones show the query or the variables full height, one at a time.
  const showVariables = phonePane ? phonePane === "variables" : variablesOpen;
  return (
    <section
      aria-label="Query editor"
      className={cn(
        "relative flex min-w-0 flex-[1_1_0] flex-col",
        phonePane === "response" && "hidden"
      )}
    >
      <DocumentTabs />
      <div
        className={cn(
          "graphql-editor min-h-0 flex-1",
          phonePane === "variables" && "hidden!"
        )}
      >
        <QueryEditor />
      </div>
      {/*
        The variables editor stays mounted while hidden: GraphiQL keeps one
        Monaco editor per pane, and unmounting it leaves GraphiQL holding a
        disposed editor that crashes the next time the pane opens.
      */}
      <div
        aria-hidden={!showVariables}
        className={cn(
          "border-wz-line-1 bg-wz-inset flex flex-none flex-col overflow-hidden",
          showVariables ? "h-44 border-t" : "h-0",
          phonePane === "variables" && "h-auto min-h-0 flex-1"
        )}
        data-testid="variables-pane"
        inert={!showVariables}
      >
        <div className="flex h-[34px] flex-none items-center px-4 text-[12px] font-medium max-sm:hidden">
          Variables
        </div>
        <div className="graphql-editor graphql-variables min-h-0 flex-1">
          <VariableEditor />
        </div>
      </div>
      <div
        className="absolute inset-x-0 z-10 mx-auto flex w-max max-w-[calc(100%-24px)] flex-col items-center gap-2"
        style={{ bottom: variablesOpen && !phonePane ? 192 : 16 }}
      >
        {saveOpen ? (
          <SavePopover
            onCancel={() => setSaveOpen(false)}
            onSave={async (name) => {
              const saved = await onSave(name);
              if (saved) {
                setSaveOpen(false);
                flash("save");
              }
              return saved;
            }}
            organizationName={organizationName}
          />
        ) : null}
        {confirming ? (
          <MutationConfirm
            onAnswer={onAnswerConfirm}
            operationName={confirming.operationName}
            storeName={storeName}
          />
        ) : null}
        <Dock aria-label="Query tools" className="gap-0.5">
          <RunButton
            danger={danger}
            onRun={() => {
              setSaveOpen(false);
              onRun();
            }}
            phase={phase}
          />
          <DockSeparator />
          <ToolButton
            done={done === "prettify"}
            icon={WandSparkles}
            label="Prettify"
            onClick={() => {
              prettifyEditors();
              flash("prettify");
            }}
            shortLabel="Prettify"
          />
          <ToolButton
            className="max-xl:hidden!"
            done={done === "merge"}
            icon={Merge}
            label="Merge fragments"
            onClick={() => {
              mergeQuery();
              flash("merge");
            }}
            shortLabel="Merge"
          />
          <ToolButton
            done={done === "copy"}
            icon={Copy}
            label="Copy query"
            onClick={() => {
              copyQuery();
              flash("copy");
            }}
            shortLabel="Copy"
          />
          <ToolButton
            done={done === "save"}
            icon={Bookmark}
            label="Save query"
            onClick={() => setSaveOpen((open) => !open)}
            pressed={saveOpen}
            shortLabel="Save"
          />
          <DockSeparator />
          <ToolButton
            className="max-sm:hidden!"
            icon={Variable}
            label="Variables"
            onClick={() => onVariablesOpenChange(!variablesOpen)}
            pressed={variablesOpen}
            shortLabel="Variables"
          />
          <DockSeparator />
          {panelTool("docs", "Docs", BookOpen)}
          {panelTool("explorer", "Explorer", ListTree)}
          {panelTool("history", "History", History)}
        </Dock>
      </div>
    </section>
  );
}
