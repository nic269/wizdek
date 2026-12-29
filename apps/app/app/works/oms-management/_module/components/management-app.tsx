"use client";
import {
  Button,
  EmptyState,
  PageFrame,
  PageHeader,
  PageTitle,
  Plus,
  RefreshCw,
  SegmentedControl,
  type SegmentedOption,
  ShellHeader,
  SlidersHorizontal,
  Warehouse,
} from "@repo/design-system";
import {
  QueryClient,
  QueryClientContext,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type React from "react";
import { useContext, useEffect, useState } from "react";
import {
  sidebarConnections,
  sidebarConnectionsKey,
} from "../../../../lib/oms-connections";
import type { Actor, PublicProfile } from "../lib/contracts";
import {
  MANAGEMENT_ROOT,
  type ManagementSection,
  managementHref,
} from "../lib/navigation";
import { BusinessTools } from "./business-tools";
import { ConnectionEditor } from "./connection-editor";
import { ConnectionSwitcher, EnvironmentPill } from "./connection-switcher";
import { Diagnostics } from "./diagnostics";
import { ConnectionSettings } from "./management-settings";
import { ErrorNotice, refreshView } from "./oms-ui";
import { SiteConfig } from "./site-config";

type Tab = "logs" | "maintenance" | "overview" | "settings" | "tools";

const TABS: SegmentedOption<Tab>[] = [
  { label: "Overview", value: "overview" },
  { label: "Debug logs", value: "logs" },
  { label: "Site config", value: "maintenance" },
  { label: "Tools", value: "tools" },
  { label: "Settings", value: "settings" },
];

/** Cron jobs sit on the Site config tab, as on the board. */
const TAB_OF: Record<ManagementSection, Tab> = {
  cron: "maintenance",
  logs: "logs",
  maintenance: "maintenance",
  overview: "overview",
  settings: "settings",
  tools: "tools",
};

const ShellLink = ({
  children,
  className,
  href,
}: {
  children: React.ReactNode;
  className?: string;
  href: string;
}) => (
  <Link className={className} href={href}>
    {children}
  </Link>
);
const connectionsAssumed = (
  pending: boolean,
  error: Error | null,
  count: number | undefined
) => pending || Boolean(error) || (count ?? 0) > 0;

function confirmDiscard(message: string) {
  const ask = window.confirm;
  return ask(message);
}
export async function request<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const response = await fetch(`${MANAGEMENT_ROOT}/api/${path}`, {
    cache: "no-store",
    ...options,
    headers: {
      ...(options?.method
        ? { "content-type": "application/json", "x-oms-action": "1" }
        : {}),
      ...options?.headers,
    },
  });
  const data = await response.json();
  if (response.status === 401 && typeof window !== "undefined") {
    window.dispatchEvent(new Event("oms-session-expired"));
  }
  if (!response.ok) {
    throw new Error(
      data.error?.message ?? "The request could not be completed."
    );
  }
  return data;
}
export function ManagementApp({
  adding = false,
  profileId,
  section = "overview",
}: {
  /** Opens the add-connection drawer, as links ending in ?new=1 ask. */
  adding?: boolean;
  profileId?: string | undefined;
  section?: ManagementSection;
}) {
  const shell = useContext(QueryClientContext);
  // Keep target data isolated from the rest of Wizdek's query cache.
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            gcTime: 0,
            refetchOnWindowFocus: true,
            retry: false,
            staleTime: 0,
          },
        },
      })
  );
  return (
    <QueryClientProvider client={client}>
      <ManagementContent
        adding={adding}
        client={client}
        profileId={profileId}
        section={section}
        shell={shell}
      />
    </QueryClientProvider>
  );
}
function ManagementContent({
  adding,
  client,
  shell,
  profileId,
  section,
}: {
  adding: boolean;
  client: QueryClient;
  shell: QueryClient | undefined;
  profileId?: string | undefined;
  section: ManagementSection;
}) {
  const router = useRouter();
  const [expired, setExpired] = useState(false);
  const [editing, setEditing] = useState<PublicProfile | "new" | null>(null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (adding) {
      setEditing("new");
    }
  }, [adding]);
  /** Drops ?new=1 once the drawer closes, so a reload doesn't reopen it. */
  const doneAdding = () => {
    if (adding) {
      router.replace(managementHref(section, profileId));
    }
  };
  const catalog = useQuery({
    queryFn: ({ signal }) =>
      request<{ actor: Actor; profiles: PublicProfile[] }>("profiles", {
        signal,
      }),
    queryKey: ["oms-catalog"],
    staleTime: 30_000,
  });
  const profile = catalog.data?.profiles.find((p) => p.id === profileId);
  useEffect(() => {
    if (shell && catalog.data) {
      const key = sidebarConnectionsKey(catalog.data.actor.id);
      void shell.cancelQueries({ queryKey: key });
      shell.setQueryData(key, sidebarConnections(catalog.data.profiles));
    }
  }, [shell, catalog.data]);
  const actorId = catalog.data?.actor.id;
  useEffect(() => {
    let active = true;
    let lastFocus = Number.NEGATIVE_INFINITY;
    let deferred: number | undefined;
    let pending = false;
    const expire = () => {
      setExpired(true);
      client.clear();
    };
    window.addEventListener("oms-session-expired", expire);
    const renew = async () => {
      if (!actorId || document.visibilityState !== "visible" || pending) {
        return;
      }
      pending = true;
      window.clearTimeout(deferred);
      try {
        const response = await fetch("/api/identity", {
          cache: "no-store",
          credentials: "same-origin",
        });
        const identity = response.ok ? await response.json() : null;
        if (active && (!identity || identity.user.id !== actorId)) {
          setExpired(true);
          client.clear();
        }
      } catch {
        if (active) {
          setExpired(true);
          client.clear();
        }
      } finally {
        pending = false;
      }
    };
    // Verify the first return immediately. Keep one trailing check so a
    // session change during a burst of focus events cannot go unnoticed.
    const onFocus = () => {
      if (document.visibilityState !== "visible" || !actorId) {
        return;
      }
      window.clearTimeout(deferred);
      const remaining = lastFocus + 30_000 - Date.now();
      if (remaining > 0) {
        deferred = window.setTimeout(onFocus, remaining);
        return;
      }
      lastFocus = Date.now();
      renew();
    };
    renew();
    const timer = setInterval(renew, 600_000);
    window.addEventListener("focus", onFocus);
    return () => {
      active = false;
      clearInterval(timer);
      window.clearTimeout(deferred);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("oms-session-expired", expire);
    };
  }, [client, actorId]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
      }
    };
    // Protect unsaved forms when leaving through the shared Wizdek navigation.
    const intercept = (event: MouseEvent) => {
      const anchor =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (dirty && anchor && !confirmDiscard("Discard unsaved OMS changes?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", intercept, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", intercept, true);
    };
  }, [dirty]);
  async function navigate(
    next: ManagementSection,
    id = profileId,
    confirmed = false
  ) {
    if (!confirmed && dirty && !confirmDiscard("Discard unsaved changes?")) {
      return;
    }
    await client.cancelQueries();
    client.removeQueries({ predicate: (q) => q.queryKey[0] !== "oms-catalog" });
    setEditing(null);
    setDirty(false);
    router.push(managementHref(next, id));
  }
  // Without a chosen connection, open the first one, as Database does.
  const firstId = catalog.data?.profiles.find((p) => p.enabled)?.id;
  useEffect(() => {
    if (!profileId && firstId) {
      router.replace(managementHref(section, firstId));
    }
  }, [firstId, profileId, router, section]);
  if (expired) {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-4 p-8">
        <PageHeader
          description="Your Wizdek session could not be verified."
          title="Sign in to continue"
        />
        <Button
          nativeButton={false}
          render={
            <Link
              href={`/sign-in?callbackUrl=${encodeURIComponent(managementHref(section, profileId))}`}
            />
          }
        >
          Continue with Wizdek
        </Button>
      </div>
    );
  }
  const enabledProfiles = (catalog.data?.profiles ?? []).filter(
    (p) => p.enabled
  );
  // Until the catalog loads, assume connections exist so the header is stable.
  const hasConnections = connectionsAssumed(
    catalog.isPending,
    catalog.error,
    catalog.data?.profiles.length
  );
  const tab = TAB_OF[section];
  const refresh = () =>
    refreshView(
      client.invalidateQueries({}, { throwOnError: true }),
      "OMS data"
    );

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <ShellHeader
        actions={
          <HeaderActions
            dirty={dirty}
            onEdit={setEditing}
            onRefresh={refresh}
            profile={profile}
          />
        }
        crumbs={[
          { label: "Works" },
          profile
            ? { href: managementHref("overview"), label: "OMS management" }
            : { label: "OMS management" },
          ...(profile
            ? [
                {
                  label: (
                    <ConnectionSwitcher
                      canAdd={hasConnections}
                      onAdd={() => setEditing("new")}
                      onPick={(next) => {
                        if (
                          dirty &&
                          !confirmDiscard("Discard unsaved changes?")
                        ) {
                          return;
                        }
                        navigate(section, next.id, true);
                      }}
                      profile={profile}
                      profiles={enabledProfiles}
                    />
                  ),
                },
              ]
            : []),
        ]}
        linkComponent={ShellLink}
        // Phones pick the connection in the page, under the title.
        phoneBack={false}
      />
      <PageFrame>
        <PageTitle
          actions={
            <TitleActions
              canAdd={hasConnections}
              onAdd={() => setEditing("new")}
              profile={profile}
            />
          }
          description="Inspect workflow logs and manage site configuration for one OMS connection. Every change is recorded in the management audit log."
          title="OMS management"
        />
        {profile ? (
          <div className="flex items-center gap-1 sm:hidden">
            <div className="min-w-0 flex-1">
              <ConnectionSwitcher
                canAdd={hasConnections}
                field
                onAdd={() => setEditing("new")}
                onPick={(next) => {
                  if (dirty && !confirmDiscard("Discard unsaved changes?")) {
                    return;
                  }
                  navigate(section, next.id, true);
                }}
                profile={profile}
                profiles={enabledProfiles}
              />
            </div>
            <ConnectionButtons
              dirty={dirty}
              onEdit={setEditing}
              onRefresh={refresh}
              profile={profile}
            />
          </div>
        ) : null}
        {profile ? (
          <SegmentedControl
            aria-label="OMS sections"
            className="self-start"
            onValueChange={(next) => navigate(next)}
            options={TABS}
            size="lg"
            value={tab}
          />
        ) : null}
        <ManagementView
          actor={catalog.data?.actor}
          error={catalog.error}
          onAdd={() => setEditing("new")}
          onSelect={(id) => navigate(section, id)}
          pending={catalog.isPending}
          profile={profile}
          profiles={catalog.data?.profiles ?? []}
          section={section}
          setDirty={setDirty}
        />
        {editing !== null && (
          <ConnectionEditor
            onClose={() => {
              setEditing(null);
              setDirty(false);
              doneAdding();
            }}
            onDirty={() => setDirty(true)}
            onSaved={async (savedProfileId) => {
              setDirty(false);
              setEditing(null);
              if (!savedProfileId) {
                doneAdding();
              }
              await catalog.refetch();
              if (savedProfileId) {
                navigate("overview", savedProfileId, true);
              }
            }}
            profile={editing === "new" ? null : editing}
            profiles={catalog.data?.profiles ?? []}
          />
        )}
      </PageFrame>
    </section>
  );
}

export { queryKey } from "../lib/contracts";

/** The title's right side: the environment, or Add connection before one is chosen. */
function TitleActions({
  canAdd,
  onAdd,
  profile,
}: {
  canAdd: boolean;
  onAdd: () => void;
  profile: PublicProfile | undefined;
}) {
  if (profile) {
    // Phones show the environment on the connection field instead.
    return (
      <span className="max-sm:hidden">
        <EnvironmentPill long profile={profile} />
      </span>
    );
  }
  if (!canAdd) {
    return null;
  }
  return (
    <Button className="h-9" onClick={onAdd} variant="secondary">
      <Plus aria-hidden="true" />
      Add connection
    </Button>
  );
}

interface ConnectionButtonProps {
  dirty: boolean;
  onEdit: (profile: PublicProfile) => void;
  onRefresh: () => void;
  profile: PublicProfile | undefined;
}

/**
 * The header's right side: the revision, connection settings and refresh.
 * Phones show them beside the connection field, so the header stays empty.
 */
function HeaderActions(props: ConnectionButtonProps) {
  return (
    <span className="contents max-sm:hidden" data-wide-only="">
      {props.profile ? (
        <span className="bg-wz-raised text-wz-fg-3 inline-flex h-5 items-center rounded-full px-[7px] text-[11px] font-medium whitespace-nowrap tabular-nums">
          revision {props.profile.revision}
        </span>
      ) : null}
      <ConnectionButtons {...props} />
    </span>
  );
}

/** Connection settings and refresh, as icon buttons. */
function ConnectionButtons({
  dirty,
  onEdit,
  onRefresh,
  profile,
}: ConnectionButtonProps) {
  return (
    <>
      {profile?.capabilities.includes("profiles:edit") ? (
        <Button
          aria-label="Connection settings"
          className="wz-tipb size-8 max-sm:size-10"
          onClick={() => onEdit(profile)}
          size="icon"
          variant="ghost"
        >
          <SlidersHorizontal aria-hidden="true" />
        </Button>
      ) : null}
      <Button
        aria-label={
          dirty
            ? "Save or discard changes before refreshing"
            : "Refresh OMS data"
        }
        className="wz-tipb wz-tip-end size-8 max-sm:size-10"
        disabled={dirty}
        onClick={onRefresh}
        size="icon"
        variant="ghost"
      >
        <RefreshCw aria-hidden="true" />
      </Button>
    </>
  );
}

function ManagementView({
  actor,
  profiles,
  profile,
  section,
  pending,
  error,
  setDirty,
  onAdd,
  onSelect,
}: {
  onAdd: () => void;
  actor: Actor | undefined;
  profiles: PublicProfile[];
  profile: PublicProfile | undefined;
  section: ManagementSection;
  pending: boolean;
  error: Error | null;
  setDirty: (dirty: boolean) => void;
  onSelect: (id: string) => Promise<void>;
}) {
  if (pending) {
    return (
      <p className="text-wz-fg-4 m-0 text-[13px]" role="status">
        Verifying access…
      </p>
    );
  }
  if (error) {
    return <ErrorNotice message={error.message} />;
  }
  if (profile && actor) {
    let content = (
      <Diagnostics actor={actor} profile={profile} section={section} />
    );
    if (section === "settings") {
      content = (
        <ConnectionSettings
          actor={actor}
          profile={profile}
          setDirty={setDirty}
        />
      );
    } else if (section === "tools") {
      content = <BusinessTools profile={profile} setDirty={setDirty} />;
    } else if (section === "maintenance" || section === "cron") {
      content = (
        <SiteConfig actor={actor} profile={profile} setDirty={setDirty} />
      );
    }
    return (
      <div
        className="flex flex-col gap-5"
        key={`${actor.id}:${profile.id}:${profile.revision}:${section}`}
      >
        {content}
      </div>
    );
  }
  if (profiles.length === 0) {
    return (
      <EmptyState
        action={
          <Button onClick={onAdd} type="button">
            <Plus className="size-4" />
            Add connection
          </Button>
        }
        className="m-auto max-w-[520px] gap-3.5"
        description="Add a database connection to view logs and configure OMS access."
        icon={<Warehouse />}
        title="Connect an OMS environment"
      />
    );
  }
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {profiles
        .filter((p) => p.enabled)
        .map((p) => (
          <button
            className="wz-card border-wz-line-2 bg-wz-panel hover:border-wz-border-3 focus-visible:ring-wz-accent flex flex-col items-start gap-1.5 rounded-[12px] border px-4 py-3.5 text-left outline-none focus-visible:ring-2"
            key={p.id}
            onClick={() => onSelect(p.id)}
            type="button"
          >
            <span className="flex items-center gap-2 font-medium">
              {p.name}
              <EnvironmentPill profile={p} />
            </span>
            <span className="text-wz-fg-4 font-mono text-[12px]">
              {p.databaseLabel}
            </span>
          </button>
        ))}
    </div>
  );
}
