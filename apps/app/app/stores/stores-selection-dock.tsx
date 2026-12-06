"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Activity,
  Button,
  DockButton,
  DockConfirm,
  DockSeparator,
  Download,
  Layers,
  RefreshCw,
  SelectionDock,
  toast,
  Unplug,
} from "@repo/design-system";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { plural } from "../lib/format";
import {
  checkStore,
  describeFailures,
  downloadStoresCsv,
  forEachStore,
  reconnectStore,
  reconnectsInPlace,
} from "./store-actions";
import { latestVersion, type Store, sortVersions } from "./store-labels";

type Panel = "disconnect" | "version" | null;

/** Toasts the outcome of a bulk action: one line when all went well. */
const report = (
  verb: string,
  outcome: Awaited<ReturnType<typeof forEachStore>>
) => {
  if (outcome.failed.length === 0) {
    toast.success(`${verb} ${plural(outcome.succeeded, "store")}`);
    return;
  }
  toast.error(
    `${plural(outcome.failed.length, "store")} failed: ${verb.toLowerCase()}`,
    { description: describeFailures(outcome.failed) }
  );
};

/** Reconnects through the app where it can; checks the others again. */
export const reconnectAll = async (stores: readonly Store[]) => {
  // OAuth leaves the page, so only app credentials reconnect in bulk.
  const outcome = await forEachStore(stores, (store) =>
    reconnectsInPlace(store) && store.strategy === "CLIENT_CREDENTIALS"
      ? reconnectStore(store)
      : checkStore(store)
  );
  report("Reconnected", outcome);
};

const VersionPanel = ({
  onApplied,
  onCancel,
  stores,
}: {
  onApplied: () => Promise<void>;
  onCancel: () => void;
  stores: readonly Store[];
}) => {
  const id = useId();
  const source =
    stores.find(({ status }) => status === "CONNECTED") ?? stores[0];
  const versions = useQuery({
    enabled: Boolean(source && source.status === "CONNECTED"),
    queryFn: async () =>
      (await apiClient.shopifyStores.versions({ storeId: source?.id ?? "" }))
        .data,
    queryKey: ["store-api-versions", source?.id],
    staleTime: 10 * 60_000,
  });
  const all = versions.data?.versions ?? [];
  const supported = sortVersions(all).filter(({ supported: ok }) => ok);
  const latest = latestVersion(all);
  const [picked, setPicked] = useState("");
  const value = picked || latest || supported[0]?.handle || "";
  const [busy, setBusy] = useState(false);
  const apply = async () => {
    setBusy(true);
    const outcome = await forEachStore(stores, (store) =>
      apiClient.shopifyStores.update({ apiVersion: value, storeId: store.id })
    );
    setBusy(false);
    report(`Set ${value} on`, outcome);
    await onApplied();
  };
  return (
    <div
      aria-label="Set API version"
      className="wz-up border-wz-border bg-wz-surface absolute inset-x-0 bottom-[84px] z-16 mx-auto flex w-[min(420px,calc(100%-32px))] flex-col gap-3 rounded-[14px] border p-4 shadow-[0_18px_44px_color-mix(in_srgb,var(--wz-shadow)_50%,transparent)]"
      role="dialog"
    >
      <div className="flex flex-col gap-1">
        <label className="text-[14px] font-semibold" htmlFor={id}>
          Set the API version of {plural(stores.length, "store")}
        </label>
        <span className="text-wz-fg-3 text-[13px]">
          Queries and flows on these stores call this Admin API version.
        </span>
      </div>
      <select
        className="bg-wz-panel border-wz-border text-wz-fg h-9 rounded-[8px] border px-2 font-mono text-[13px]"
        disabled={busy || supported.length === 0}
        id={id}
        onChange={(event) => setPicked(event.target.value)}
        value={value}
      >
        {supported.length === 0 ? (
          <option value="">
            {versions.isLoading
              ? "Loading versions…"
              : "No connected store to ask"}
          </option>
        ) : null}
        {supported.map((version) => (
          <option key={version.handle} value={version.handle}>
            {version.handle}
            {version.handle === latest ? " · latest" : ""}
          </option>
        ))}
      </select>
      {versions.isError ? (
        <span className="text-wz-red-3 text-[12.5px]">
          {getApiErrorMessage(versions.error, "Couldn't load the versions.")}
        </span>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button disabled={busy} onClick={onCancel} variant="ghost">
          Cancel
        </Button>
        <Button
          aria-busy={busy}
          className="min-w-[120px]"
          disabled={busy || !value}
          onClick={apply}
        >
          {busy ? "Applying…" : "Apply"}
        </Button>
      </div>
    </div>
  );
};

/** The bulk actions for the checked stores. */
export function StoresSelectionDock({
  onChanged,
  onClear,
  stores,
}: {
  onChanged: () => Promise<void>;
  onClear: () => void;
  stores: readonly Store[];
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
      await onChanged();
    } finally {
      setBusy(false);
    }
  };
  const production = stores.filter(({ environment }) => environment === "PROD");
  const toDisconnect = stores.filter(({ status }) => status !== "DISCONNECTED");

  return (
    <>
      {panel === "version" ? (
        <VersionPanel
          onApplied={async () => {
            setPanel(null);
            await onChanged();
          }}
          onCancel={() => setPanel(null)}
          stores={stores}
        />
      ) : null}
      {panel === "disconnect" ? (
        <DockConfirm
          busy={busy}
          confirmLabel={`Disconnect ${plural(toDisconnect.length, "store")}`}
          danger={production.length > 0}
          description={
            production.length > 0
              ? `${plural(production.length, "production store")} included. Their tokens are removed and flows that target them stop running until they're reconnected.`
              : "Their tokens are removed and flows that target them stop running until they're reconnected."
          }
          onCancel={() => setPanel(null)}
          onConfirm={() =>
            run(async () => {
              const outcome = await forEachStore(toDisconnect, (store) =>
                apiClient.shopifyStores.disconnect({ storeId: store.id })
              );
              report("Disconnected", outcome);
              setPanel(null);
              onClear();
            })
          }
          title={`Disconnect ${plural(toDisconnect.length, "store")}?`}
        />
      ) : null}
      <SelectionDock count={stores.length} onClear={onClear}>
        <DockButton
          disabled={busy}
          label="Reconnect"
          onClick={() => run(() => reconnectAll(stores))}
        >
          <RefreshCw />
        </DockButton>
        <DockButton
          disabled={busy}
          label="Check health"
          onClick={() =>
            run(async () => {
              report("Checked", await forEachStore(stores, checkStore));
            })
          }
        >
          <Activity />
        </DockButton>
        <DockButton
          disabled={busy}
          label="Set API version"
          onClick={() => setPanel(panel === "version" ? null : "version")}
          pressed={panel === "version"}
        >
          <Layers />
        </DockButton>
        <DockButton
          label="Export CSV"
          onClick={() => {
            const file = downloadStoresCsv(stores);
            toast.success(`Exported ${plural(stores.length, "store")}`, {
              description: file,
            });
          }}
        >
          <Download />
        </DockButton>
        <DockSeparator />
        <DockButton
          danger
          disabled={busy || toDisconnect.length === 0}
          label="Disconnect"
          onClick={() => setPanel("disconnect")}
        >
          <Unplug />
        </DockButton>
      </SelectionDock>
    </>
  );
}
