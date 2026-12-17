"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  ArrowLeft,
  Button,
  cn,
  EnvPill,
  LoaderCircle,
  Lock,
  Play,
  RotateCcw,
  SegmentedControl,
  ShellHeader,
  usePhone,
} from "@repo/design-system";
import {
  AlertDialog,
  AlertDialogBody,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@repo/design-system/components/ui/alert-dialog";
import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useActiveOrganization } from "../lib/active-organization";
import { usePermissions } from "../lib/permissions";
import { useDatabaseConnections } from "../lib/queries";
import { ConnectionSwitcher } from "./connection-switcher";
import type { DatabaseConnection } from "./database-labels";
import { type DatabaseTable, previewQuery } from "./sql-model";
import { type SqlOutput, SqlResults } from "./sql-results";
import { TableExplorer } from "./table-explorer";

const CodeEditor = dynamic(
  () => import("../functions/[functionId]/code-editor"),
  {
    loading: () => (
      <p className="text-wz-fg-4 px-4 text-[13px]">Loading editor…</p>
    ),
    ssr: false,
  }
);

const addressOf = (connection: DatabaseConnection) =>
  `${connection.username}@${connection.host}:${connection.port}/${connection.databaseName}`;

function WriteDialog({
  connection,
  sql,
  onClose,
  onConfirm,
}: {
  connection: DatabaseConnection;
  sql: string | null;
  onClose: () => void;
  onConfirm: (sql: string) => void;
}) {
  return (
    <AlertDialog
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      open={sql !== null}
    >
      <AlertDialogContent className="max-h-[90dvh] data-[size=default]:sm:max-w-[560px]">
        <AlertDialogHeader>
          <AlertDialogTitle>Run SQL with write access?</AlertDialogTitle>
          <AlertDialogDescription>
            Changes commit immediately. Check the target and statement before
            continuing.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogBody className="min-h-0 overflow-auto">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="break-all">{connection.name}</strong>
            <EnvPill environment={connection.environment} />
          </div>
          <code className="text-wz-fg-3 text-[12px] break-all">
            {addressOf(connection)}
          </code>
          <pre className="bg-wz-inset border-wz-line-2 m-0 max-h-[36dvh] shrink-0 overflow-auto rounded-[8px] border p-3 text-[13px] break-all whitespace-pre-wrap">
            {sql}
          </pre>
        </AlertDialogBody>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            onClick={() => {
              if (sql) {
                onConfirm(sql);
              }
            }}
            variant="danger"
          >
            Run with write access
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const INITIAL_SQL = "SELECT current_database(), current_user;";

function SqlWorkspace({
  connection,
  canWrite,
}: {
  connection: DatabaseConnection;
  canWrite: boolean;
}) {
  const phone = usePhone();
  const [pane, setPane] = useState<"tables" | "query">("query");
  const [sql, setSql] = useState(INITIAL_SQL);
  const [revision, setRevision] = useState(0);
  const [draft, setDraft] = useState<string | null>(null);
  const [preview, setPreview] = useState<DatabaseTable | null>(null);
  const [mode, setMode] = useState<"read" | "write">("read");
  const [review, setReview] = useState<string | null>(null);
  const [output, setOutput] = useState<SqlOutput>({ status: "idle" });
  const busy = output.status === "running";
  const running = useRef(false);
  const target = {
    connectionId: connection.id,
    connectionVersion: connection.updatedAt,
  };
  const catalog = useQuery({
    queryKey: [
      "database-tables",
      connection.organizationId,
      connection.id,
      connection.updatedAt,
    ],
    queryFn: async () =>
      (await apiClient.databaseConnections.tables(target)).data,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });

  const execute = async (
    statement: string,
    write = false,
    table: DatabaseTable | null = null
  ) => {
    if (running.current || !statement.trim()) {
      return;
    }
    running.current = true;
    setPreview(table);
    setReview(null);
    setOutput({ status: "running" });
    try {
      const { data } = await apiClient.databaseConnections.query({
        ...target,
        sql: statement,
        ...(write ? { confirmWriteTo: connection.name } : {}),
      });
      setOutput({ status: "complete", result: data, table });
      if (write) {
        setMode("read");
        // CREATE TABLE AS reports SELECT, so command tags cannot identify all DDL.
        catalog.refetch();
      }
    } catch (error) {
      const message = getApiErrorMessage(error, "Could not run SQL.");
      setOutput({
        status: "error",
        message: write
          ? `${message} Check the database before retrying if the connection was lost.`
          : message,
      });
    } finally {
      running.current = false;
    }
  };

  const writeMode = canWrite && mode === "write";
  const run = () => {
    if (busy || !sql.trim() || review) {
      return;
    }
    if (writeMode) {
      setReview(sql);
    } else {
      execute(sql);
    }
  };
  const replaceSql = (text: string) => {
    setSql(text);
    setRevision((value) => value + 1);
    setMode("read");
  };
  const previewTable = (table: DatabaseTable) => {
    if (!preview || sql !== previewQuery(preview)) {
      setDraft(sql);
    }
    const query = previewQuery(table);
    replaceSql(query);
    setPane("query");
    execute(query, false, table);
  };

  return (
    <>
      {phone ? (
        <div className="flex-none px-3 py-2">
          <SegmentedControl
            aria-label="SQL panes"
            onValueChange={setPane}
            options={[
              { label: "Tables", value: "tables" },
              { label: "Query", value: "query" },
            ]}
            value={pane}
          />
        </div>
      ) : null}
      <div className="border-wz-line-2 flex min-h-0 min-w-0 flex-1 border-t">
        <div
          className={cn(
            "border-wz-line-2 w-[245px] shrink-0 border-r max-sm:w-full max-sm:border-r-0 xl:w-[280px]",
            phone && pane !== "tables" && "hidden"
          )}
        >
          <TableExplorer
            busy={busy}
            error={catalog.error ? getApiErrorMessage(catalog.error) : null}
            loading={catalog.isFetching}
            onPreview={previewTable}
            onRefresh={() => catalog.refetch()}
            selected={preview}
            tables={catalog.data?.tables ?? []}
            truncated={catalog.data?.truncated ?? false}
          />
        </div>
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-1 flex-col",
            phone && pane !== "query" && "hidden"
          )}
        >
          <div className="border-wz-line-2 flex flex-none flex-wrap items-center gap-2 border-b px-3 py-2">
            <h2 className="m-0 mr-1 text-[13px] font-semibold max-lg:hidden">
              Query
            </h2>
            {draft === null ? null : (
              <Button
                aria-label="Restore previous SQL"
                disabled={busy}
                onClick={() => {
                  replaceSql(draft);
                  setDraft(null);
                  setPreview(null);
                  setOutput({ status: "idle" });
                }}
                size="icon-sm"
                title="Restore previous SQL"
                variant="ghost"
              >
                <RotateCcw aria-hidden="true" />
              </Button>
            )}
            <span className="text-wz-fg-4 ml-auto text-[12px] max-lg:hidden">
              ⌘ / Ctrl + Enter
            </span>
            {canWrite ? (
              <div className="max-lg:mr-auto">
                <SegmentedControl
                  aria-label="SQL access"
                  onValueChange={setMode}
                  options={[
                    { label: "Read only", value: "read", disabled: busy },
                    { label: "Write", value: "write", disabled: busy },
                  ]}
                  size="sm"
                  value={mode}
                />
              </div>
            ) : (
              <span className="text-wz-fg-3 flex items-center gap-1 text-[12px] max-lg:mr-auto">
                <Lock className="size-3" />
                Read only
              </span>
            )}
            <Button
              aria-busy={busy}
              disabled={busy || !sql.trim()}
              onClick={run}
              size="sm"
              variant={writeMode ? "danger" : "default"}
            >
              {busy ? (
                <LoaderCircle aria-hidden="true" className="animate-spin" />
              ) : (
                <Play aria-hidden="true" />
              )}
              {writeMode ? "Review SQL" : "Run"}
            </Button>
          </div>
          <fieldset
            aria-label="SQL editor"
            className="m-0 h-[36%] min-h-[85px] min-w-0 shrink-0 overflow-hidden border-0 p-0"
            onKeyDownCapture={(event) => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                event.stopPropagation();
                run();
              }
            }}
          >
            {phone ? (
              <textarea
                aria-label="SQL statement"
                autoCapitalize="off"
                autoCorrect="off"
                className="h-full w-full resize-none border-0 bg-transparent p-3 font-mono text-[16px] leading-6 outline-none"
                onChange={(event) => setSql(event.target.value)}
                readOnly={busy}
                spellCheck={false}
                value={sql}
              />
            ) : (
              <CodeEditor
                activePath="query.sql"
                files={[{ path: "query.sql", content: sql }]}
                modelScope={`database-${connection.id}`}
                onChange={(_, value) => setSql(value)}
                readOnly={busy}
                revision={revision}
              />
            )}
          </fieldset>
          <SqlResults output={output} />
        </div>
      </div>
      {canWrite ? (
        <WriteDialog
          connection={connection}
          onClose={() => setReview(null)}
          onConfirm={(statement) => execute(statement, true)}
          sql={review}
        />
      ) : null}
    </>
  );
}

export function SqlConsole({
  connectionId,
  organizationId,
}: {
  connectionId: string;
  organizationId: string;
}) {
  const router = useRouter();
  const { organization } = useActiveOrganization();
  const { can, isLoading } = usePermissions();
  const allowed =
    organization?.id === organizationId &&
    can("databases:read") &&
    can("databases:query");
  const connections = useDatabaseConnections(organizationId, allowed);
  const current = connections.data?.find((item) => item.id === connectionId);
  const phone = usePhone();
  const back = `/database/${connectionId}`;
  const picker =
    current && allowed ? (
      <ConnectionSwitcher
        connection={current}
        connections={connections.data ?? []}
        field={phone}
        onPick={(item) => router.push(`/database/${item.id}/query`)}
      />
    ) : null;
  const loading = isLoading || (allowed && connections.isPending);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <ShellHeader
        crumbs={[
          { label: "Database", href: back },
          { label: phone ? "SQL editor" : (picker ?? "SQL editor") },
        ]}
        linkComponent={Link}
        phoneBack={false}
      />
      {current && allowed ? (
        <>
          <div className="flex min-w-0 flex-none items-center gap-2 px-3 py-2">
            <Button
              aria-label="Back to connection"
              nativeButton={false}
              render={<Link href={back} />}
              size="icon-sm"
              variant="ghost"
            >
              <ArrowLeft aria-hidden="true" />
            </Button>
            <h1 className="m-0 shrink-0 text-[15px] font-semibold">
              SQL editor
            </h1>
            {phone ? null : <EnvPill environment={current.environment} />}
            <code
              className="text-wz-fg-3 min-w-0 truncate text-[12px] max-sm:ml-auto"
              title={addressOf(current)}
            >
              {phone ? current.databaseName : addressOf(current)}
            </code>
          </div>
          {phone ? <div className="px-3">{picker}</div> : null}
          <SqlWorkspace
            canWrite={can("databases:write")}
            connection={current}
            key={`${current.id}-${current.updatedAt}`}
          />
        </>
      ) : (
        <div
          className="text-wz-fg-3 flex flex-1 items-center justify-center gap-2 text-[13px]"
          role="status"
        >
          {loading ? (
            "Loading connection…"
          ) : (
            <>
              Connection unavailable in this workspace.{" "}
              <Link href="/database">Back to Database</Link>
            </>
          )}
        </div>
      )}
    </div>
  );
}
