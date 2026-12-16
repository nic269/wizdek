"use client";
import { Button, InlineAlert, RefreshCw } from "@repo/design-system";
import { Skeleton } from "@repo/design-system/components/ui/skeleton";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { type Actor, type PublicProfile, queryKey } from "../lib/contracts";
import { mergeCronJobs, type SiteConfigData } from "../lib/site-config";
import { AccessPolicyEditor } from "./access-policy-editor";
import { CronControls } from "./cron-controls";
import { request } from "./management-app";
import { ErrorNotice, Panel, refreshView } from "./oms-ui";
import { MaintenanceEditor, OperationHistory } from "./operation-controls";
import {
  GeneralSiteSettings,
  ShopifyAppsSettings,
} from "./shopify-app-settings";

export function SiteConfig({
  profile,
  actor,
  setDirty,
}: {
  profile: PublicProfile;
  actor: Actor;
  setDirty: (dirty: boolean) => void;
}) {
  const [syntaxOpen, setSyntaxOpen] = useState(false);
  const dirtySections = useRef(new Set<string>());
  const queryClient = useQueryClient();
  const [hasDirtySections, setLocalDirty] = useState(false);
  function sectionDirty(section: string, dirty: boolean) {
    if (dirty) {
      queryClient
        .cancelQueries({
          queryKey: queryKey(
            actor.id,
            { profileId: profile.id, revision: profile.revision },
            "global",
            "site-config"
          ),
        })
        .catch(() => undefined);
      dirtySections.current.add(section);
    } else {
      dirtySections.current.delete(section);
    }
    const hasChanges = dirtySections.current.size > 0;
    setLocalDirty(hasChanges);
    setDirty(hasChanges);
  }
  const target = { profileId: profile.id, revision: profile.revision };
  const query = useQuery({
    enabled: !hasDirtySections,
    queryFn: ({ signal }) =>
      request<{ target: typeof target; data: SiteConfigData }>(
        `site-config?${new URLSearchParams({ profileId: profile.id, revision: String(profile.revision) })}`,
        { signal }
      ),
    queryKey: queryKey(actor.id, target, "global", "site-config"),
    refetchOnWindowFocus: false,
  });
  const data =
    query.data?.target.profileId === profile.id &&
    query.data.target.revision === profile.revision
      ? query.data.data
      : null;
  if (query.isPending) {
    return <Skeleton className="h-64 w-full rounded-[12px]" />;
  }
  if (query.error) {
    return (
      <Panel title="Unable to load Site config">
        <ErrorNotice message={query.error.message} />
        <Button
          className="h-8 self-start"
          onClick={() =>
            refreshView(query.refetch({ throwOnError: true }), "site settings")
          }
          variant="secondary"
        >
          Try again
        </Button>
      </Panel>
    );
  }
  if (!data) {
    return null;
  }
  const cronJobs = data.cron ? mergeCronJobs(data.cron) : [];
  return (
    <>
      {profile.hasApi ? null : (
        <InlineAlert
          title="Settings are read and saved directly in the selected database."
          tone="info"
        >
          Add the OMS API connection to manage the access policy or run jobs
          immediately.
        </InlineAlert>
      )}
      {data.maintenance ? (
        <MaintenanceEditor
          data={data.maintenance}
          key={data.maintenance.version ?? "initial"}
          profile={profile}
          setDirty={(dirty) => sectionDirty("maintenance", dirty)}
        />
      ) : (
        <ErrorNotice message="Maintenance settings are unavailable with this database's schema or permissions." />
      )}
      {profile.hasApi ? (
        <AccessPolicyEditor
          actor={actor}
          key={`${profile.id}:${profile.revision}`}
          profile={profile}
          setDirty={(dirty) => sectionDirty("access-policy", dirty)}
        />
      ) : null}
      <Panel
        action={
          <div className="flex items-center gap-1">
            <button
              aria-expanded={syntaxOpen}
              className="text-wz-accent-2 hover:text-wz-accent-3 border-0 bg-transparent px-1.5 text-[13px] whitespace-nowrap max-xl:min-h-8"
              onClick={() => setSyntaxOpen((open) => !open)}
              type="button"
            >
              Cron syntax help
            </button>
            <Button
              aria-label="Refresh cron jobs"
              className="wz-tip wz-tip-end size-8"
              disabled={query.isFetching || dirtySections.current.size > 0}
              onClick={() =>
                refreshView(
                  query.refetch({ throwOnError: true }),
                  "site settings"
                )
              }
              size="icon"
              variant="ghost"
            >
              <RefreshCw
                aria-hidden="true"
                className={query.isFetching ? "animate-spin" : ""}
              />
            </Button>
          </div>
        }
        bodyClassName="px-0 pb-0 gap-0"
        description={`Schedules use ${data.cron?.timeZone ?? data.settings.siteTimezone}. Changes are loaded dynamically and do not require a restart.`}
        title="Cron jobs"
      >
        {syntaxOpen ? (
          <div className="px-[18px] pb-3.5">
            <CronSyntaxHelp />
          </div>
        ) : null}
        {data.cron ? (
          <div className="border-wz-line-1 border-t">
            {cronJobs.map((job) => (
              <CronControls
                job={job}
                key={`${String(job.jobKey ?? job.key)}:${String(job.updatedAt ?? "initial")}`}
                profile={profile}
                setDirty={(dirty) =>
                  sectionDirty(`cron:${String(job.jobKey ?? job.key)}`, dirty)
                }
                timeZone={data.cron?.timeZone ?? data.settings.siteTimezone}
              />
            ))}
            {cronJobs.length ? null : (
              <p className="text-wz-fg-4 m-0 px-[18px] py-4 text-[13px]">
                No cron jobs are registered.
              </p>
            )}
          </div>
        ) : (
          <div className="px-[18px] pb-[18px]">
            <ErrorNotice message="Cron jobs are unavailable with this database's schema or permissions." />
          </div>
        )}
      </Panel>
      {data.maintenance ? (
        <GeneralSiteSettings
          key={data.settingsVersion}
          profile={profile}
          setDirty={(dirty) => sectionDirty("general", dirty)}
          settings={data.settings}
          version={data.settingsVersion}
        />
      ) : null}
      <ShopifyAppsSettings
        apiVersion={data.settings.shopifyApiVersion}
        apps={data.apps}
        available={data.appsAvailable}
        profile={profile}
        requiredScopes={data.settings.shopifyRequiredScopes}
        setDirty={(dirty) => sectionDirty("apps", dirty)}
      />
      <OperationHistory profile={profile} />
    </>
  );
}

/** The five cron fields and the common operators, beside the job list. */
function CronSyntaxHelp() {
  return (
    <aside
      aria-label="Cron syntax help"
      className="bg-wz-inset border-wz-line-2 flex flex-col gap-3 rounded-[12px] border p-4"
    >
      <h3 className="text-wz-fg-6 text-[12px] font-medium tracking-[0.06em] uppercase">
        Cron syntax
      </h3>
      <pre className="text-wz-fg-2 font-mono text-[12px] leading-[22px] tracking-[-0.01em]">
        {`┌ minute      0–59
│ ┌ hour      0–23
│ │ ┌ day     1–31
│ │ │ ┌ month 1–12
│ │ │ │ ┌ weekday 0–6
* * * * *`}
      </pre>
      <div className="bg-wz-line-2 h-px" />
      <dl className="flex flex-col gap-1.5 text-[13px]">
        {(
          [
            ["*/5", "every 5 units"],
            ["1-5", "range"],
            ["0,30", "list"],
          ] as const
        ).map(([syntax, meaning]) => (
          <div className="flex items-center gap-2" key={syntax}>
            <dt className="w-[90px] font-mono text-[12px] tracking-[-0.01em]">
              {syntax}
            </dt>
            <dd className="text-wz-fg-4">{meaning}</dd>
          </div>
        ))}
      </dl>
      <div className="bg-wz-line-2 h-px" />
      <p className="text-wz-fg-4 text-[12px]">
        Run immediately queues the job once and records an operation. On
        production it asks for confirmation.
      </p>
    </aside>
  );
}
