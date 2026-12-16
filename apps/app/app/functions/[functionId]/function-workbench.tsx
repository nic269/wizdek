"use client";

import {
  Button,
  Check,
  cn,
  Dock,
  DockButton,
  DockSeparator,
  ErrorAlert,
  LoaderCircle,
  Lock,
  notifyAction,
  PanelLeft,
  PanelRight,
  Play,
  Save,
  Settings,
  ShellHeader,
  Shimmer,
  Square,
  TABLET_WIDE,
  TriangleAlert,
  useMinWidth,
  usePhone,
  WandSparkles,
} from "@repo/design-system";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/design-system/components/ui/dialog";
import { RUNTIME_LABELS } from "@repo/functions/definition";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { actionSchema, paramsToSend, selectedActionKey } from "./action-form";
import { CompactTabs, type CompactView, FilePicker } from "./compact-workbench";
import { EditorTabs } from "./editor-tabs";
import { FileTree } from "./file-tree";
import { FileTreeResizer } from "./file-tree-resizer";
import { HistoryTab } from "./history-tab";
import { formatRunDuration, OutputTab } from "./output-tab";
import { PackagesStatus } from "./packages-status";
import { RunTab } from "./run-tab";
import { SettingsDrawer } from "./settings-drawer";
import { SidePanel, type SidePanelTab } from "./side-panel";
import { type FunctionEditor, useFunctionEditor } from "./use-function-editor";
import { type FunctionRunState, useFunctionRun } from "./use-function-run";
import {
  useWorkbenchLayout,
  type WorkbenchLayoutState,
} from "./use-workbench-layout";

/** Files Monaco can format: TypeScript, JavaScript and JSON. */
const FORMATTABLE = /\.(m?[jt]s|json)$/;

// Monaco needs the browser.
const CodeEditor = dynamic(() => import("./code-editor"), {
  loading: () => <div className="bg-card h-full" />,
  ssr: false,
});

export interface FunctionWorkbenchProps {
  /** May edit and save; otherwise the editor is read-only. */
  canManage: boolean;
  canRun: boolean;
  functionId: string;
}

const WorkbenchSkeleton = () => (
  <div className="flex flex-1 flex-col" role="status">
    <span className="sr-only">Loading function</span>
    <div className="border-border flex items-center gap-3 border-b px-3.5 py-3.5">
      <Shimmer className="w-40" />
      <Shimmer className="w-20" />
    </div>
    <div className="bg-sunken flex-1" />
  </div>
);

const ConflictDialog = ({ editor }: { editor: FunctionEditor }) => (
  <Dialog
    onOpenChange={(open) => {
      if (!open) {
        editor.dismissConflict();
      }
    }}
    open={editor.hasConflict}
  >
    <DialogContent className="sm:max-w-[460px]">
      <DialogHeader>
        <DialogTitle>These files were changed by someone else</DialogTitle>
        <DialogDescription>
          Newer files were saved while you were editing. Your changes are still
          in the editor. Reload to get the newer files and lose your changes, or
          keep editing and copy what you need first.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button
          onClick={editor.dismissConflict}
          type="button"
          variant="outline"
        >
          Keep editing
        </Button>
        <Button onClick={() => editor.reload()} type="button">
          Reload newer files
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

/** Runs wait for packages that are installing or failed to install. */
const packagesAllowRun = (fn: FunctionEditor["fn"]) =>
  fn?.depsStatus !== "BUILDING" && fn?.depsStatus !== "FAILED";

const RESULT_MS = 3000;

/** Seconds since a time, ticking while `active`. */
const useElapsed = (
  since: Date | string | null | undefined,
  active: boolean
) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) {
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [active]);
  if (!(active && since)) {
    return null;
  }
  return Math.max(0, (now - new Date(since).getTime()) / 1000);
};

/** The run's outcome for a few seconds after it ends, else null. */
const useJustFinished = (run: FunctionRunState) => {
  const [shownFor, setShownFor] = useState<string | null>(null);
  const wasActive = useRef(false);
  const finished = run.run;
  const runId = finished?.id ?? null;
  useEffect(() => {
    if (run.isActive) {
      wasActive.current = true;
      setShownFor(null);
    } else if (wasActive.current && runId) {
      wasActive.current = false;
      setShownFor(runId);
    }
  }, [run.isActive, runId]);
  useEffect(() => {
    if (!shownFor) {
      return;
    }
    const timer = setTimeout(() => setShownFor(null), RESULT_MS);
    return () => clearTimeout(timer);
  }, [shownFor]);
  return shownFor && finished?.id === shownFor ? finished : null;
};

const resultLabel = (run: NonNullable<FunctionRunState["run"]>) => {
  if (run.status === "CANCELED") {
    return "Canceled";
  }
  const duration =
    run.durationMs === null ? "" : ` · ${formatRunDuration(run.durationMs)}`;
  if (run.exitCode === null) {
    return `${run.status === "SUCCEEDED" ? "Succeeded" : "Failed"}${duration}`;
  }
  return `Exit ${run.exitCode}${duration}`;
};

/** The dock's main button: run, then how the run is going, then its result. */
const RunDockButton = ({
  disabled,
  editor,
  isDirty,
  onRun,
  run,
}: {
  disabled: boolean;
  editor: FunctionEditor;
  isDirty: boolean;
  onRun: () => void;
  run: FunctionRunState;
}) => {
  const elapsed = useElapsed(
    run.run?.startedAt ?? run.run?.createdAt,
    run.isActive
  );
  const finished = useJustFinished(run);
  let content: ReactNode;
  let key = "idle";
  if (editor.isSaving) {
    key = "saving";
    content = (
      <>
        <LoaderCircle aria-hidden="true" className="animate-spin" />
        Saving…
      </>
    );
  } else if (run.isStarting) {
    key = "starting";
    content = (
      <>
        <LoaderCircle aria-hidden="true" className="animate-spin" />
        Starting run…
      </>
    );
  } else if (run.isActive) {
    key = "running";
    content = (
      <>
        <LoaderCircle aria-hidden="true" className="animate-spin" />
        {run.run?.cancelRequestedAt
          ? "Stopping…"
          : `Running ${(elapsed ?? 0).toFixed(1)} s`}
      </>
    );
  } else if (finished) {
    key = "done";
    const ok = finished.status === "SUCCEEDED";
    content = (
      <>
        {ok ? (
          <Check aria-hidden="true" className="text-wz-green-2" />
        ) : (
          <TriangleAlert aria-hidden="true" className="text-wz-red-2" />
        )}
        {resultLabel(finished)}
      </>
    );
  } else {
    content = (
      <>
        <Play aria-hidden="true" className="size-[13px]" />
        {isDirty ? "Save and run" : "Run"}
        <kbd className="text-wz-dim rounded-[4px] px-[5px] font-[inherit] text-[11px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--wz-shadow)_15%,transparent)] max-sm:hidden">
          ⌘↵
        </kbd>
      </>
    );
  }
  return (
    <Button
      aria-busy={key !== "idle" && key !== "done"}
      aria-keyshortcuts="Meta+Enter"
      className="h-9 min-w-[164px] rounded-[10px] pr-2.5 pl-3 tabular-nums"
      disabled={disabled}
      onClick={onRun}
      type="button"
    >
      <span className="wz-swap gap-1.5" key={key}>
        {content}
      </span>
    </Button>
  );
};

/** The floating tools under the editor: run, stop, save, format, panes. */
const EditorDock = ({
  canFormat,
  canManage,
  canRun,
  className,
  editor,
  layout,
  toggles,
  onFormat,
  onRun,
  onSave,
  run,
}: {
  canFormat: boolean;
  canManage: boolean;
  canRun: boolean;
  className: string;
  editor: FunctionEditor;
  layout: WorkbenchLayoutState;
  /** Which layout toggles it offers: both, the file tree only, or none. */
  toggles: "all" | "files" | "none";
  onFormat: () => void;
  onRun: () => void;
  onSave: () => void;
  run: FunctionRunState;
}) => (
  <Dock aria-label="Editor tools" className={className}>
    {canRun ? (
      <RunDockButton
        disabled={
          run.isStarting ||
          run.isActive ||
          editor.isSaving ||
          !packagesAllowRun(editor.fn)
        }
        editor={editor}
        isDirty={editor.isDirty && canManage}
        onRun={onRun}
        run={run}
      />
    ) : null}
    {canRun && run.isActive ? (
      <DockButton
        danger
        disabled={run.isCanceling || Boolean(run.run?.cancelRequestedAt)}
        label="Stop run"
        onClick={run.cancel}
        shortLabel="Stop"
      >
        <Square />
      </DockButton>
    ) : null}
    {canRun ? <DockSeparator /> : null}
    {canManage ? (
      <DockButton
        disabled={editor.isSaving || !editor.isDirty}
        label="Save · ⌘S"
        onClick={onSave}
      >
        <Save />
      </DockButton>
    ) : null}
    {canManage ? (
      <DockButton disabled={!canFormat} label="Format" onClick={onFormat}>
        <WandSparkles />
      </DockButton>
    ) : null}
    {toggles === "none" ? null : (
      <DockButton
        label={layout.showFiles ? "Hide files" : "Show files"}
        onClick={layout.toggleFiles}
        pressed={layout.showFiles}
        shortLabel="Files"
      >
        <PanelLeft />
      </DockButton>
    )}
    {toggles === "all" ? (
      <DockButton
        label={layout.showPanel ? "Hide run panel" : "Show run panel"}
        onClick={layout.togglePanel}
        pressed={layout.showPanel}
        shortLabel="Run panel"
      >
        <PanelRight />
      </DockButton>
    ) : null}
  </Dock>
);

const DEPS_CHIPS = {
  BUILDING: {
    className:
      "text-wz-amber-2 bg-[color-mix(in_srgb,var(--wz-amber)_12%,transparent)]",
    dot: "bg-wz-amber wz-pulse",
    label: "Installing packages",
  },
  FAILED: {
    className:
      "text-wz-red-3 bg-[color-mix(in_srgb,var(--wz-red)_12%,transparent)]",
    dot: "bg-wz-red",
    label: "Packages failed",
  },
  READY: {
    className:
      "text-wz-green-3 bg-[color-mix(in_srgb,var(--wz-green)_12%,transparent)]",
    dot: "bg-wz-green",
    label: "Ready",
  },
} as const;

const CHIP =
  "inline-flex h-5 items-center gap-1.5 rounded-full px-[7px] text-[11px] font-medium whitespace-nowrap";

/** Whether runs can start, and whether this person may edit. */
const HeaderChips = ({
  canManage,
  fn,
}: {
  canManage: boolean;
  fn: NonNullable<FunctionEditor["fn"]>;
}) => {
  const chip = DEPS_CHIPS[fn.depsStatus === "NONE" ? "READY" : fn.depsStatus];
  return (
    <span
      className="flex min-w-0 items-center gap-2 max-sm:hidden"
      data-wide-only
    >
      <span className={cn(CHIP, chip.className)}>
        <span className={cn("size-1.5 rounded-full", chip.dot)} />
        {chip.label}
      </span>
      <span className={cn(CHIP, "bg-wz-raised text-wz-fg-3 max-xl:hidden")}>
        {RUNTIME_LABELS[fn.runtime]}
      </span>
      {canManage ? null : (
        <span className={cn(CHIP, "bg-wz-raised text-wz-fg-3")}>
          <Lock aria-hidden="true" className="size-[11px]" />
          Read-only
        </span>
      )}
    </span>
  );
};

/** "Unsaved · 2 files" or "Saved", then the settings button. */
const HeaderActions = ({
  canManage,
  editor,
  onOpenSettings,
}: {
  canManage: boolean;
  editor: FunctionEditor;
  onOpenSettings: () => void;
}) => {
  const count = editor.dirtyPaths.size;
  return (
    <>
      {canManage ? (
        <span
          className="text-wz-fg-4 inline-flex items-center gap-1.5 text-[12px]"
          role="status"
        >
          {count > 0 ? (
            <span className="wz-swap gap-1.5" key="dirty">
              <span className="bg-wz-amber size-1.5 rounded-full" />
              Unsaved · {count} {count === 1 ? "file" : "files"}
            </span>
          ) : (
            <span className="wz-swap gap-1.5" key="clean">
              <Check aria-hidden="true" className="size-3.5" />
              Saved
            </span>
          )}
        </span>
      ) : null}
      <Button
        aria-label="Settings"
        className="h-8 gap-2 pr-3 pl-2.5 max-sm:size-10 max-sm:p-0"
        onClick={onOpenSettings}
        type="button"
        variant="secondary"
      >
        <Settings aria-hidden="true" />
        <span className="max-sm:hidden">Settings</span>
      </Button>
    </>
  );
};

/** What shows at this width: the views, columns and dock toggles. */
const arrange = ({
  codeShown,
  compact,
  layout,
  phone,
  tab,
}: {
  codeShown: boolean;
  compact: boolean;
  layout: WorkbenchLayoutState;
  phone: boolean;
  tab: SidePanelTab;
}) => {
  const view: CompactView = compact && !codeShown ? tab : "code";
  let toggles: "all" | "files" | "none" = "all";
  if (phone) {
    toggles = "none";
  } else if (compact) {
    toggles = "files";
  }
  return {
    showFiles: layout.showFiles && !phone && view === "code",
    showPanel: compact ? view !== "code" : layout.showPanel,
    toggles,
    view,
  };
};

export function FunctionWorkbench({
  canManage,
  canRun,
  functionId,
}: FunctionWorkbenchProps) {
  const editor = useFunctionEditor(functionId);
  const run = useFunctionRun(functionId);
  const [tab, setTab] = useState<SidePanelTab>("run");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [formatRequest, setFormatRequest] = useState(0);
  const layout = useWorkbenchLayout();
  const { openPanel } = layout;
  const phone = usePhone();
  const compact = !useMinWidth(TABLET_WIDE);
  const [codeShown, setCodeShown] = useState(true);
  /** Shows a panel tab, opening the panel if it was hidden. */
  const showTab = useCallback(
    (next: SidePanelTab) => {
      setTab(next);
      openPanel();
      setCodeShown(false);
    },
    [openPanel]
  );
  // `?run=<id>` opens that run's output, as links from the dashboard do.
  const linkedRunId = useSearchParams().get("run");
  const { select } = run;
  const openedLink = useRef<string | null>(null);
  useEffect(() => {
    // Once per link, so picking another run in History is not undone.
    if (linkedRunId && openedLink.current !== linkedRunId) {
      openedLink.current = linkedRunId;
      select(linkedRunId);
      showTab("output");
    }
  }, [linkedRunId, select, showTab]);
  const [requestedAction, setRequestedAction] = useState("");
  const [actionValues, setActionValues] = useState(
    () => new Map<string, Record<string, unknown>>()
  );
  const starting = useRef(false);
  const { fn, isDirty, save } = editor;

  const actionKey = fn ? selectedActionKey(fn, requestedAction) : "";
  const setValues = (values: Record<string, unknown>) =>
    setActionValues((current) => new Map(current).set(actionKey, values));

  // Closing or leaving the page with unsaved changes asks first.
  useEffect(() => {
    if (!isDirty) {
      return;
    }
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  const saveFiles = useCallback(
    () =>
      notifyAction(save(), {
        error: "Could not save the files",
        loading: "Saving files…",
        success: "Files saved",
      }),
    [save]
  );

  // A run always uses the saved source, so unsaved edits are saved first.
  const startRun = useCallback(() => {
    if (
      !(fn && canRun) ||
      (isDirty && !canManage) ||
      starting.current ||
      run.isStarting ||
      run.isActive ||
      editor.isSaving ||
      !packagesAllowRun(fn)
    ) {
      return;
    }
    starting.current = true;
    const submit = async () => {
      const saved = isDirty ? await save() : fn;
      const schema = actionSchema(saved, actionKey);
      if (
        selectedActionKey(saved, actionKey) !== actionKey ||
        (actionKey && (!schema || saved.paramsStale || saved.paramsError)) ||
        (actionKey &&
          JSON.stringify(schema) !==
            JSON.stringify(actionSchema(fn, actionKey)))
      ) {
        showTab("run");
        throw new Error(
          "Review the saved action and its parameters before running."
        );
      }
      const params = paramsToSend(
        schema ?? null,
        actionValues.get(actionKey) ?? {}
      );
      try {
        await run.start(params, actionKey);
        showTab("output");
      } catch (cause) {
        showTab("run");
        throw cause;
      }
    };
    notifyAction(
      submit().finally(() => {
        starting.current = false;
      }),
      {
        error: "Could not start the run",
        loading: isDirty ? "Saving files and starting run…" : "Starting run…",
        success: "Run submitted",
      }
    );
  }, [
    actionKey,
    showTab,
    actionValues,
    canManage,
    canRun,
    editor.isSaving,
    fn,
    isDirty,
    run,
    save,
  ]);

  // ⌘S saves and ⌘↵ runs, wherever the focus is. The listener runs before
  // Monaco's own key handling so ⌘↵ does not also insert a line.
  const shortcuts = useRef({ canManage, canRun, isDirty, saveFiles, startRun });
  shortcuts.current = { canManage, canRun, isDirty, saveFiles, startRun };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) {
        return;
      }
      const { current } = shortcuts;
      if (event.key.toLowerCase() === "s" && current.canManage) {
        event.preventDefault();
        event.stopPropagation();
        if (current.isDirty) {
          current.saveFiles();
        }
      } else if (event.key === "Enter" && current.canRun) {
        event.preventDefault();
        event.stopPropagation();
        current.startRun();
      }
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () =>
      window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, []);

  if (editor.loadError) {
    return (
      <div className="p-6">
        <ErrorAlert
          message={editor.loadError}
          onRetry={() => editor.reload()}
          title="Couldn't load the function."
        />
      </div>
    );
  }
  if (!fn) {
    return <WorkbenchSkeleton />;
  }

  // Below 1024px one view fills the width at a time; phones pick files from
  // a sheet, so the tree column is for wider screens.
  const { showFiles, showPanel, toggles, view } = arrange({
    codeShown,
    compact,
    layout,
    phone,
    tab,
  });
  const renderDock = () => (
    <EditorDock
      canFormat={Boolean(
        editor.activePath && FORMATTABLE.test(editor.activePath)
      )}
      canManage={canManage}
      canRun={canRun}
      className="absolute inset-x-0 bottom-4 z-10 mx-auto max-sm:inset-x-2.5 max-sm:bottom-2.5"
      editor={editor}
      layout={layout}
      onFormat={() => setFormatRequest((count) => count + 1)}
      onRun={startRun}
      onSave={saveFiles}
      run={run}
      toggles={toggles}
    />
  );

  return (
    // Positioned and clipped, so nothing inside (Monaco's input area, hidden
    // form inputs) can make the page scroll around the workbench.
    <div className="relative flex min-h-[640px] flex-1 flex-col overflow-hidden">
      <ShellHeader
        actions={
          <HeaderActions
            canManage={canManage}
            editor={editor}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        }
        crumbs={[
          { href: "/functions", label: "Functions" },
          {
            label: (
              <h1 className="m-0 truncate font-mono text-[13px] font-medium">
                {fn.name}
              </h1>
            ),
          },
        ]}
        lead={<HeaderChips canManage={canManage} fn={fn} />}
        linkComponent={Link}
      />

      {editor.error ? (
        <ErrorAlert
          className="m-3 mb-0 flex-none"
          message={editor.error}
          title="Not saved."
        />
      ) : null}

      {compact ? (
        <CompactTabs
          isRunning={run.isActive}
          onChange={(next) => {
            if (next === "code") {
              setCodeShown(true);
            } else {
              showTab(next);
            }
          }}
          view={view}
        />
      ) : null}
      <div className="flex min-h-0 flex-1">
        {showFiles ? (
          <div
            className="border-wz-line-1 relative flex flex-none flex-col border-r"
            style={{ width: layout.filesWidth }}
          >
            <FileTree canManage={canManage} editor={editor} />
            <FileTreeResizer
              onResize={layout.setFilesWidth}
              width={layout.filesWidth}
            />
          </div>
        ) : null}
        <section
          aria-label="Code editor"
          className={cn(
            "relative flex min-w-0 flex-1 flex-col",
            view !== "code" && "hidden"
          )}
        >
          {phone ? (
            <FilePicker canManage={canManage} editor={editor} />
          ) : (
            <EditorTabs editor={editor} />
          )}
          <div className="min-h-0 flex-1">
            {editor.activePath ? (
              <CodeEditor
                activePath={editor.activePath}
                files={editor.drafts}
                formatRequest={formatRequest}
                modelScope={fn.id}
                onChange={editor.updateFile}
                readOnly={!canManage}
                revision={editor.revision}
              />
            ) : (
              <p className="text-wz-fg-4 p-6 text-[13px]">
                Choose a file to open it.
              </p>
            )}
          </div>
          {compact ? null : renderDock()}
        </section>
        {showPanel ? (
          <SidePanel
            compact={compact}
            isRunning={run.isActive}
            onTabChange={setTab}
            tab={tab}
          >
            {tab === "run" ? (
              <RunTab
                actionKey={actionKey}
                canRun={canRun}
                error={run.startError}
                fn={fn}
                isBusy={
                  run.isStarting ||
                  run.isActive ||
                  editor.isSaving ||
                  !packagesAllowRun(fn)
                }
                key={actionKey}
                onActionChange={setRequestedAction}
                onValuesChange={setValues}
                packages={
                  <PackagesStatus
                    canManage={canManage}
                    fn={fn}
                    isReinstalling={editor.isReinstalling}
                    onReinstall={editor.reinstallPackages}
                  />
                }
                values={actionValues.get(actionKey) ?? {}}
              />
            ) : null}
            {tab === "output" ? <OutputTab fn={fn} state={run} /> : null}
            {tab === "history" ? (
              <HistoryTab
                fn={fn}
                onSelect={(runId) => {
                  run.select(runId);
                  setTab("output");
                }}
                selectedRunId={run.runId}
              />
            ) : null}
          </SidePanel>
        ) : null}
      </div>
      {compact ? renderDock() : null}

      <SettingsDrawer
        canManage={canManage}
        canRun={canRun}
        editor={editor}
        fn={fn}
        onOpenChange={setSettingsOpen}
        open={settingsOpen}
      />
      <ConflictDialog editor={editor} />
    </div>
  );
}
