"use client";

import "graphiql/setup-workers/webpack";
import "graphiql/style.css";
import "./graphql-console.css";
import {
  GraphiQLProvider,
  useGraphiQL,
  useGraphiQLActions,
  useOperationsEditorState,
  useTheme,
} from "@graphiql/react";
import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Braces,
  Button,
  isAtLeast,
  SegmentedControl,
  ShellHeader,
  StateCard,
  TABLET,
  TriangleAlert,
  toast,
  usePhone,
} from "@repo/design-system";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useActiveOrganization } from "../lib/active-organization";
import { GRAPHQL_EDITOR_THEMES } from "../lib/editor-themes";
import { type Store, useStores } from "../lib/queries";
import { useAppTheme } from "../lib/use-app-theme";
import { sortVersions } from "../stores/store-labels";
import { setConsoleBridge } from "./console-bridge";
import { type ApiVersion, ConsoleHeader } from "./console-header";
import { type HistoryEntry, useConsoleHistory } from "./console-history";
import {
  ConsolePanel,
  DocsPanel,
  ExplorerPanel,
  HistoryPanel,
  type PanelId,
} from "./console-panel";
import { createConsoleStorage } from "./console-storage";
import { WizdekEditorTheme } from "./editor-theme";
import { operationOf } from "./operation-kind";
import { QueryEditorPane, type RunPhase } from "./query-editor-pane";
import { ResponsePane, type TabOutcome } from "./response-pane";
import {
  type SavedQuery,
  savedQueriesKey,
  useSavedQueries,
} from "./saved-queries";
import {
  type ExecutionOutcome,
  type SentRun,
  useConsoleFetcher,
} from "./use-console-fetcher";

const SELECTED_STORE_KEY = "selected-store";
const COST_DEBUG_KEY = "cost-debug";
const PANEL_KEY = "panel";
const VARIABLES_KEY = "variables-open";
const SIDEBAR_COLLAPSED_KEY = "wizdek.sidebar-collapsed";
const CRUMBS = [{ label: "Shopify" }, { label: "GraphQL console" }];
const DEFAULT_QUERY = `query ShopName {
  shop {
    name
  }
}
`;
/** How long the Run button shows the last result before it reads Run again. */
const RESULT_MS = 2200;
const FLASH_MS = 700;
const FRESH_MS = 2200;
const PANELS: readonly PanelId[] = ["docs", "explorer", "history"];

type PhonePane = "query" | "response" | "variables";

interface PendingConfirmation {
  operationName: string | null;
  resolve: (confirmed: boolean) => void;
}

type Storage = ReturnType<typeof createConsoleStorage>;

const readPanel = (storage: Storage): PanelId | null => {
  const stored = storage.getItem(PANEL_KEY);
  if (stored === "none") {
    return null;
  }
  return PANELS.find((panel) => panel === stored) ?? "explorer";
};

const sidebarCollapsed = () => {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
};

const sameText = (a: string, b: string) => a.trim() === b.trim();

/** The Run button's face after a run: its time, or how many errors. */
const phaseOf = (outcome: ExecutionOutcome): RunPhase => {
  if (outcome.kind === "refused") {
    return outcome.canceled ? { kind: "idle" } : { errors: 1, kind: "error" };
  }
  const { graphqlErrorCount, httpStatus } = outcome.result;
  const failed = httpStatus < 200 || httpStatus >= 300;
  if (graphqlErrorCount > 0 || failed) {
    return { errors: Math.max(1, graphqlErrorCount), kind: "error" };
  }
  return { kind: "ok", time: `${outcome.durationMs} ms` };
};

/** Keeps GraphiQL's light or dark editor in step with the app's theme. */
function ThemeSync({ mode }: { mode: "dark" | "light" }) {
  const { setTheme } = useTheme();
  useEffect(() => setTheme(mode), [mode, setTheme]);
  return <WizdekEditorTheme mode={mode} />;
}

/**
 * Opens a query in a tab: the tab that already holds the same text, or a new
 * one. A new tab starts from GraphiQL's default, so the text is written in
 * once it is active.
 */
const useOpenInTab = () => {
  const tabs = useGraphiQL((state) => state.tabs);
  const queryEditor = useGraphiQL((state) => state.queryEditor);
  const variableEditor = useGraphiQL((state) => state.variableEditor);
  const { addTab, changeTab } = useGraphiQLActions();
  return useCallback(
    ({ query, variables }: { query: string; variables: string }) => {
      const index = tabs.findIndex((tab) => sameText(tab.query ?? "", query));
      if (index >= 0) {
        changeTab(index);
        return;
      }
      addTab();
      queryEditor?.setValue(query);
      variableEditor?.setValue(variables);
    },
    [addTab, changeTab, queryEditor, tabs, variableEditor]
  );
};

function Workspace({
  activeTabRef,
  apiVersion,
  confirming,
  costDebug,
  history,
  onAnswerConfirm,
  onCostDebugChange,
  onPanel,
  outcomes,
  panel,
  phase,
  savedQueries,
  onSave,
  storage,
  organizationName,
  store,
  flash,
}: {
  activeTabRef: RefObject<string | null>;
  apiVersion: string;
  confirming: PendingConfirmation | null;
  costDebug: boolean;
  flash: boolean;
  history: ReturnType<typeof useConsoleHistory>;
  onAnswerConfirm: (confirmed: boolean) => void;
  onCostDebugChange: (next: boolean) => void;
  onPanel: (panel: PanelId | null) => void;
  onSave: (input: {
    name: string;
    query: string;
    variables: string;
  }) => Promise<boolean>;
  organizationName: string;
  outcomes: Readonly<Record<string, TabOutcome>>;
  panel: PanelId | null;
  phase: RunPhase;
  savedQueries: readonly SavedQuery[] | undefined;
  storage: Storage;
  store: Store;
}) {
  const [variablesOpen, setVariablesOpen] = useState(
    () => storage.getItem(VARIABLES_KEY) !== "0"
  );
  const phone = usePhone();
  const [pane, setPane] = useState<PhonePane>("query");
  const [seen, setSeen] = useState<TabOutcome | undefined>();
  const tab = useGraphiQL((state) => state.tabs[state.activeTabIndex]);
  const fetching = useGraphiQL((state) => state.isFetching);
  const operationName = useGraphiQL((state) => state.operationName);
  const queryEditor = useGraphiQL((state) => state.queryEditor);
  const variableEditor = useGraphiQL((state) => state.variableEditor);
  const { run } = useGraphiQLActions();
  const [query] = useOperationsEditorState();
  const openInTab = useOpenInTab();
  const router = useRouter();
  const params = useSearchParams();
  const savedParam = params.get("saved");
  const operation = operationOf(query, operationName);
  const danger = operation.kind === "mutation" && store.environment === "PROD";

  useEffect(() => {
    activeTabRef.current = tab?.id ?? null;
  }, [activeTabRef, tab?.id]);

  // A saved query opened from the sidebar arrives as ?saved=<id>. It opens
  // once, even though the effect runs again until the URL drops the id.
  const openedParam = useRef<string | null>(null);
  useEffect(() => {
    if (!savedParam) {
      openedParam.current = null;
      return;
    }
    if (!(savedQueries && queryEditor) || openedParam.current === savedParam) {
      return;
    }
    openedParam.current = savedParam;
    const saved = savedQueries.find(({ id }) => id === savedParam);
    if (saved) {
      openInTab({ query: saved.query, variables: saved.variables ?? "" });
    } else {
      toast.error("That saved query no longer exists");
    }
    router.replace("/graphql");
  }, [openInTab, queryEditor, router, savedParam, savedQueries]);

  // The sidebar marks the saved query the open tab holds.
  const activeSavedId =
    savedQueries?.find((saved) => sameText(saved.query, query))?.id ?? null;
  useEffect(() => {
    setConsoleBridge({ activeSavedId });
  }, [activeSavedId]);
  useEffect(
    () => () => setConsoleBridge({ activeSavedId: null, freshSavedId: null }),
    []
  );

  const choosePane = (next: PhonePane) => {
    setPane(next);
    if (next === "response" && tab) {
      setSeen(outcomes[tab.id]);
    }
  };
  const toggleVariables = (open: boolean) => {
    setVariablesOpen(open);
    storage.setItem(VARIABLES_KEY, open ? "1" : "0");
  };
  const openHistory = (entry: HistoryEntry) => {
    openInTab({ query: entry.query, variables: entry.variables });
    if (phone) {
      onPanel(null);
      choosePane("query");
    }
  };
  const outcome = tab ? outcomes[tab.id] : undefined;
  // Phones show one pane; a result the person hasn't looked at marks Response.
  const unseen =
    phone && pane !== "response" && outcome !== undefined && outcome !== seen;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {phone ? (
        <div className="flex-none px-4 pt-2.5 pb-2">
          <SegmentedControl
            aria-label="Query panes"
            className="w-full"
            onValueChange={choosePane}
            options={[
              { label: "Query", value: "query" },
              { label: "Variables", value: "variables" },
              {
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    Response
                    {unseen ? (
                      <span
                        aria-label="New result"
                        className="bg-wz-green size-1.5 rounded-full"
                        role="img"
                      />
                    ) : null}
                  </span>
                ),
                value: "response",
              },
            ]}
            value={pane}
          />
        </div>
      ) : null}
      {/* Portrait tablets put the response under the query. */}
      <div className="flex min-h-0 flex-1 sm:max-lg:flex-col">
        {panel ? (
          <ConsolePanel onClose={() => onPanel(null)} panel={panel}>
            {panel === "docs" ? <DocsPanel /> : null}
            {panel === "explorer" ? <ExplorerPanel /> : null}
            {panel === "history" ? (
              <HistoryPanel
                entries={history.entries}
                onOpen={openHistory}
                onToggleFavorite={history.toggleFavorite}
              />
            ) : null}
          </ConsolePanel>
        ) : null}
        <QueryEditorPane
          confirming={confirming}
          danger={danger}
          onAnswerConfirm={onAnswerConfirm}
          onPanel={onPanel}
          onRun={run}
          onSave={(name) =>
            onSave({
              name,
              query: queryEditor?.getValue() ?? query,
              variables: variableEditor?.getValue() ?? "",
            })
          }
          onVariablesOpenChange={toggleVariables}
          organizationName={organizationName}
          panel={panel}
          phase={fetching && !confirming ? { kind: "running" } : phase}
          phonePane={phone ? pane : null}
          storeName={store.name}
          variablesOpen={variablesOpen}
        />
        <ResponsePane
          apiVersion={apiVersion}
          costDebug={costDebug}
          flash={flash}
          onCostDebugChange={onCostDebugChange}
          onRun={run}
          operationKind={operation.kind}
          outcome={outcome}
          phoneHidden={phone && pane !== "response"}
          shopDomain={store.shopDomain}
        />
      </div>
    </div>
  );
}

function Console({
  organizationId,
  organizationName,
  stores,
  userId,
}: {
  organizationId: string;
  organizationName: string;
  stores: Store[];
  userId: string;
}) {
  const storage = useMemo(
    () => createConsoleStorage(userId, organizationId),
    [organizationId, userId]
  );
  const queryClient = useQueryClient();
  const theme = useAppTheme();
  const history = useConsoleHistory(storage);
  const savedQueries = useSavedQueries(organizationId).data;
  const connected = stores.filter(({ status }) => status === "CONNECTED");
  const [storeId, setStoreId] = useState(() => {
    const remembered = storage.getItem(SELECTED_STORE_KEY);
    return (
      connected.find(({ id }) => id === remembered)?.id ??
      connected[0]?.id ??
      ""
    );
  });
  const store = stores.find(({ id }) => id === storeId) ?? connected[0];
  const [versions, setVersions] = useState<ApiVersion[]>([]);
  const [apiVersion, setApiVersion] = useState<string | undefined>();
  const [costDebug, setCostDebug] = useState(
    () => storage.getItem(COST_DEBUG_KEY) === "true"
  );
  const [outcomes, setOutcomes] = useState<Record<string, TabOutcome>>({});
  const [phase, setPhase] = useState<RunPhase>({ kind: "idle" });
  const [flash, setFlash] = useState(false);
  const [pending, setPending] = useState<PendingConfirmation | null>(null);
  const [panel, setPanel] = useState<PanelId | null>(() =>
    // Phones open the side panels from a menu, over the editor.
    isAtLeast(TABLET) ? readPanel(storage) : null
  );
  const choosePanel = (next: PanelId | null) => {
    setPanel(next);
    if (isAtLeast(TABLET)) {
      storage.setItem(PANEL_KEY, next ?? "none");
    }
  };
  const activeTabRef = useRef<string | null>(null);
  const sentRef = useRef<{ costDebug: boolean; tabId: string | null }>({
    costDebug: false,
    tabId: null,
  });
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const prod = store?.environment === "PROD";

  useEffect(
    () => () => {
      for (const timer of timers.current) {
        clearTimeout(timer);
      }
    },
    []
  );
  const later = (callback: () => void, ms: number) => {
    timers.current.push(setTimeout(callback, ms));
  };

  useEffect(() => {
    if (!store) {
      return;
    }
    let isCurrent = true;
    // Until the store answers, offer the version it was connected with.
    setVersions([
      {
        displayName: store.apiVersion,
        handle: store.apiVersion,
        supported: true,
      },
    ]);
    setApiVersion(store.apiVersion);
    apiClient.shopifyGraphql
      .versions({ storeId: store.id })
      .then(({ data }) => {
        if (isCurrent && data.versions.length > 0) {
          setVersions(sortVersions(data.versions));
        }
      })
      .catch(() => {
        // The stored version stays selectable; a run reports the real error.
      });
    return () => {
      isCurrent = false;
    };
  }, [store]);

  // Only a production mutation waits for a confirmation.
  const confirmMutation = useCallback(
    (operationName: string | null) => {
      if (!prod) {
        return Promise.resolve(true);
      }
      // A canceled run never reaches onRun; its note belongs to this tab.
      sentRef.current = { costDebug: false, tabId: activeTabRef.current };
      return new Promise<boolean>((resolve) =>
        setPending({ operationName, resolve })
      );
    },
    [prod]
  );
  const answer = (confirmed: boolean) => {
    pending?.resolve(confirmed);
    setPending(null);
  };

  const onRun = useCallback(
    (run: SentRun) => {
      sentRef.current = {
        costDebug: run.costDebug,
        tabId: activeTabRef.current,
      };
      history.record({
        operationName: run.operationName,
        query: run.query,
        variables: run.variables,
      });
    },
    [history.record]
  );
  const onOutcome = useCallback((outcome: ExecutionOutcome) => {
    const { costDebug: sentCostDebug, tabId } = sentRef.current;
    if (outcome.kind === "refused" && !outcome.canceled) {
      toast.error("The query wasn't sent", { description: outcome.message });
    }
    if (tabId) {
      setOutcomes((current) => ({
        ...current,
        [tabId]: { ...outcome, costDebug: sentCostDebug },
      }));
    }
    const next = phaseOf(outcome);
    setPhase(next);
    if (next.kind === "ok") {
      setFlash(true);
      timers.current.push(setTimeout(() => setFlash(false), FLASH_MS));
    }
    timers.current.push(
      setTimeout(() => setPhase({ kind: "idle" }), RESULT_MS)
    );
  }, []);

  const fetcher = useConsoleFetcher({
    apiVersion,
    confirmMutation,
    costDebug,
    onOutcome,
    onRun,
    storeId: store?.id ?? "",
  });

  const changeStore = (next: Store) => {
    storage.setItem(SELECTED_STORE_KEY, next.id);
    setStoreId(next.id);
    setOutcomes({});
    setPhase({ kind: "idle" });
  };
  const changeCostDebug = (next: boolean) => {
    storage.setItem(COST_DEBUG_KEY, String(next));
    setCostDebug(next);
  };

  const save = async ({
    name,
    query,
    variables,
  }: {
    name: string;
    query: string;
    variables: string;
  }) => {
    try {
      const { data } = await apiClient.savedQueries.create({
        name,
        organizationId,
        query,
        ...(variables.trim() ? { variables } : {}),
      });
      await queryClient.invalidateQueries({
        queryKey: savedQueriesKey(organizationId),
      });
      setConsoleBridge({ freshSavedId: data.id });
      later(() => setConsoleBridge({ freshSavedId: null }), FRESH_MS);
      // With the sidebar open, the new row is the confirmation.
      if (sidebarCollapsed()) {
        toast.success("Query saved", {
          description: `${name} is in Saved queries, under Mine.`,
        });
      }
      return true;
    } catch (cause) {
      toast.error("Couldn't save the query", {
        description: getApiErrorMessage(cause, "Try again."),
      });
      return false;
    }
  };

  if (!store) {
    return null;
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ConsoleHeader
        apiVersion={apiVersion ?? store.apiVersion}
        onApiVersionChange={setApiVersion}
        onPanel={choosePanel}
        onStoreChange={changeStore}
        store={store}
        stores={stores}
        versions={versions}
      />
      <GraphiQLProvider
        defaultQuery={DEFAULT_QUERY}
        editorTheme={GRAPHQL_EDITOR_THEMES}
        fetcher={fetcher}
        storage={storage}
      >
        <ThemeSync mode={theme} />
        <div className="graphql-console flex min-h-0 flex-1 flex-col">
          <Workspace
            activeTabRef={activeTabRef}
            apiVersion={apiVersion ?? store.apiVersion}
            confirming={pending}
            costDebug={costDebug}
            flash={flash}
            history={history}
            onAnswerConfirm={answer}
            onCostDebugChange={changeCostDebug}
            onPanel={choosePanel}
            onSave={save}
            organizationName={organizationName}
            outcomes={outcomes}
            panel={panel}
            phase={phase}
            savedQueries={savedQueries}
            storage={storage}
            store={store}
          />
        </div>
      </GraphiQLProvider>
    </div>
  );
}

const StateFrame = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-0 flex-1 flex-col">
    <ShellHeader crumbs={CRUMBS} />
    <div className="mx-auto flex w-full max-w-[720px] flex-col px-8 pt-10">
      {children}
    </div>
  </div>
);

export function GraphqlConsole({ userId }: { userId: string }) {
  const { organization } = useActiveOrganization();
  const organizationId = organization?.id ?? null;
  const stores = useStores(organizationId);

  if (stores.isError) {
    return (
      <StateFrame>
        <StateCard
          actions={
            <Button onClick={() => stores.refetch()} variant="secondary">
              Try again
            </Button>
          }
          icon={<TriangleAlert />}
          title="Couldn't load stores"
        >
          {getApiErrorMessage(stores.error, "The stores didn't load.")}
        </StateCard>
      </StateFrame>
    );
  }
  if (!(organization && stores.data)) {
    return (
      <StateFrame>
        <p className="text-wz-fg-4" role="status">
          Loading console…
        </p>
      </StateFrame>
    );
  }
  if (!stores.data.some(({ status }) => status === "CONNECTED")) {
    return (
      <StateFrame>
        <StateCard
          actions={
            <Button nativeButton={false} render={<Link href="/stores/new" />}>
              Connect store
            </Button>
          }
          icon={<Braces />}
          title="No connected store"
        >
          The console runs Admin GraphQL against a connected store. Connect one,
          then come back.
        </StateCard>
      </StateFrame>
    );
  }

  // Keyed by organization: tabs and history are stored per organization.
  return (
    <Console
      key={organization.id}
      organizationId={organization.id}
      organizationName={organization.name}
      stores={stores.data}
      userId={userId}
    />
  );
}
