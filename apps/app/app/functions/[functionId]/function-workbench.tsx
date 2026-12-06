"use client";

import {
  Button,
  ChevronDown,
  cn,
  ErrorAlert,
  Lock,
  notifyAction,
  PanelLeft,
  PanelRight,
  Play,
  Settings,
  ShellHeader,
  Shimmer,
  Square,
} from "@repo/design-system";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/design-system/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@repo/design-system/components/ui/dropdown-menu";
import { RUNTIME_LABELS } from "@repo/functions/definition";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  actionOptions,
  actionSchema,
  paramsToSend,
  selectedActionKey,
} from "./action-form";
import { EditorTabs } from "./editor-tabs";
import { FileTree } from "./file-tree";
import { FileTreeResizer } from "./file-tree-resizer";
import { HistoryTab } from "./history-tab";
import { OutputTab } from "./output-tab";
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

/** Runs the chosen action; with more than one, a menu picks which. */
const RunButton = ({
  actionKey,
  disabled,
  editor,
  onActionChange,
  onRun,
}: {
  actionKey: string;
  disabled: boolean;
  editor: FunctionEditor;
  onActionChange: (key: string) => void;
  onRun: () => void;
}) => {
  const options = editor.fn ? actionOptions(editor.fn) : [];
  const current = options.find((option) => option.value === actionKey);
  const runButton = (
    <Button
      aria-keyshortcuts="Meta+Enter"
      className={cn("h-8 text-sm", options.length > 1 && "rounded-r-none")}
      disabled={disabled}
      onClick={onRun}
      type="button"
    >
      <Play className="size-[13px]" />
      Run
      {current && options.length > 1 ? (
        <span className="hidden max-w-[160px] truncate font-normal opacity-80 xl:inline">
          · {current.label}
        </span>
      ) : null}
      <kbd className="text-xs font-medium opacity-70">⌘↵</kbd>
    </Button>
  );
  if (options.length < 2) {
    return runButton;
  }
  return (
    <div className="flex">
      {runButton}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label="Choose the action to run"
              className="border-l-background/25 h-8 rounded-l-none border-l px-2"
              disabled={disabled}
              type="button"
            />
          }
        >
          <ChevronDown className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuRadioGroup
            onValueChange={(value) => onActionChange(String(value))}
            value={actionKey}
          >
            <DropdownMenuLabel>Action to run</DropdownMenuLabel>
            {options.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                <span className="truncate">{option.label}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};

/** Shows or hides the file tree and the run panel. */
const PaneToggles = ({ layout }: { layout: WorkbenchLayoutState }) => (
  <div className="flex">
    <Button
      aria-label={layout.showFiles ? "Hide files" : "Show files"}
      aria-pressed={layout.showFiles}
      className="rounded-r-none"
      onClick={layout.toggleFiles}
      size="icon"
      title={layout.showFiles ? "Hide files" : "Show files"}
      type="button"
      variant="outline"
    >
      <PanelLeft className="size-4" />
    </Button>
    <Button
      aria-label={layout.showPanel ? "Hide run panel" : "Show run panel"}
      aria-pressed={layout.showPanel}
      className="-ml-px rounded-l-none"
      onClick={layout.togglePanel}
      size="icon"
      title={layout.showPanel ? "Hide run panel" : "Show run panel"}
      type="button"
      variant="outline"
    >
      <PanelRight className="size-4" />
    </Button>
  </div>
);

const HeaderActions = ({
  actionKey,
  canManage,
  canRun,
  editor,
  layout,
  onActionChange,
  onOpenSettings,
  onRun,
  onSave,
  run,
}: {
  actionKey: string;
  layout: WorkbenchLayoutState;
  canManage: boolean;
  canRun: boolean;
  editor: FunctionEditor;
  onActionChange: (key: string) => void;
  onOpenSettings: () => void;
  onRun: () => void;
  onSave: () => void;
  run: FunctionRunState;
}) => (
  <>
    <PaneToggles layout={layout} />
    {canManage ? (
      <Button
        aria-keyshortcuts="Meta+S"
        aria-label={editor.isSaving ? "Saving" : "Save"}
        className={cn(
          "h-8 text-sm",
          !editor.isDirty && "text-muted-foreground"
        )}
        disabled={editor.isSaving || !editor.isDirty}
        onClick={onSave}
        type="button"
        variant="outline"
      >
        {editor.isSaving ? "Saving…" : "Save"}
        <kbd className="text-muted-foreground text-xs font-medium tabular-nums">
          ⌘S
        </kbd>
      </Button>
    ) : null}
    <Button
      aria-label="Settings"
      onClick={onOpenSettings}
      size="icon"
      title="Settings, triggers and variables"
      type="button"
      variant="outline"
    >
      <Settings className="size-4" />
    </Button>
    {canRun && run.isActive ? (
      <Button
        className="h-8 text-sm"
        disabled={run.isCanceling || Boolean(run.run?.cancelRequestedAt)}
        onClick={run.cancel}
        type="button"
        variant="outline"
      >
        <Square className="size-3" />
        Cancel
      </Button>
    ) : null}
    {canRun && !run.isActive ? (
      <RunButton
        actionKey={actionKey}
        disabled={
          run.isStarting || editor.isSaving || !packagesAllowRun(editor.fn)
        }
        editor={editor}
        onActionChange={onActionChange}
        onRun={onRun}
      />
    ) : null}
  </>
);

export function FunctionWorkbench({
  canManage,
  canRun,
  functionId,
}: FunctionWorkbenchProps) {
  const editor = useFunctionEditor(functionId);
  const run = useFunctionRun(functionId);
  const [tab, setTab] = useState<SidePanelTab>("run");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const layout = useWorkbenchLayout();
  const { openPanel } = layout;
  /** Shows a panel tab, opening the panel if it was hidden. */
  const showTab = useCallback(
    (next: SidePanelTab) => {
      setTab(next);
      openPanel();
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

  return (
    // Positioned and clipped, so nothing inside (Monaco's input area, hidden
    // form inputs) can make the page scroll around the workbench.
    <div className="relative flex min-h-[640px] flex-1 flex-col overflow-hidden">
      <ShellHeader
        actions={
          <HeaderActions
            actionKey={actionKey}
            canManage={canManage}
            canRun={canRun}
            editor={editor}
            layout={layout}
            onActionChange={(key) => {
              setRequestedAction(key);
              showTab("run");
            }}
            onOpenSettings={() => setSettingsOpen(true)}
            onRun={startRun}
            onSave={saveFiles}
            run={run}
          />
        }
        crumbs={[
          { label: "Automation" },
          { href: "/functions", label: "Functions" },
          {
            label: (
              <h1 className="text-foreground truncate text-sm font-[550]">
                {fn.name}
              </h1>
            ),
          },
        ]}
        lead={
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="border-input text-foreground-2 inline-flex h-[22px] items-center rounded-full border px-2 text-xs font-medium">
              {RUNTIME_LABELS[fn.runtime]}
            </span>
            {canManage ? null : (
              <span className="border-input text-foreground-2 inline-flex h-[22px] items-center gap-[5px] rounded-full border px-2 text-xs font-medium">
                <Lock className="size-[11px]" />
                Read-only
              </span>
            )}
          </div>
        }
        linkComponent={Link}
      />

      {editor.error ? (
        <ErrorAlert
          className="m-3 mb-0"
          message={editor.error}
          title="Not saved."
        />
      ) : null}

      <div className="flex min-h-0 flex-1">
        {layout.showFiles ? (
          <div
            className="border-border bg-card relative flex flex-none flex-col border-r"
            style={{ width: layout.filesWidth }}
          >
            <FileTree canManage={canManage} editor={editor} />
            <FileTreeResizer
              onResize={layout.setFilesWidth}
              width={layout.filesWidth}
            />
          </div>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col">
          <EditorTabs editor={editor} />
          <div className="min-h-0 flex-1">
            {editor.activePath ? (
              <CodeEditor
                activePath={editor.activePath}
                files={editor.drafts}
                modelScope={fn.id}
                onChange={editor.updateFile}
                readOnly={!canManage}
                revision={editor.revision}
              />
            ) : (
              <p className="text-muted-foreground p-6 text-sm">
                Choose a file to open it.
              </p>
            )}
          </div>
        </div>
        {layout.showPanel ? (
          <SidePanel onTabChange={setTab} tab={tab}>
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
                isDirty={isDirty && canManage}
                key={actionKey}
                onActionChange={setRequestedAction}
                onRun={startRun}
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
            {tab === "output" ? (
              <OutputTab canRun={canRun} state={run} />
            ) : null}
            {tab === "history" ? (
              <HistoryTab
                functionId={fn.id}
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
