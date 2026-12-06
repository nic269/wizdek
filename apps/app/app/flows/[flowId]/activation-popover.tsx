"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import { Button, cn, LoaderCircle, toast } from "@repo/design-system";
import { useEffect, useState } from "react";
import { useStores } from "../../lib/queries";

export type Activation = Awaited<
  ReturnType<typeof apiClient.flows.activations.list>
>["data"][number];

/** "Active on 2 stores" or "Not activated", for the header button. */
export const activationLabel = (activations: readonly Activation[]) => {
  const active = activations.filter(({ status }) => status === "ACTIVE");
  if (active.length === 0) {
    return "Not activated";
  }
  return `Active on ${active.length} ${active.length === 1 ? "store" : "stores"}`;
};

/** Where an activation stands against the newest saved version. */
const describe = (
  activation: Activation,
  runs: number | undefined,
  newest: number
): { dot: string; note: string; tone: string } => {
  if (activation.status === "FAILED") {
    return {
      dot: "bg-wz-red",
      note: activation.error ?? "Activation failed.",
      tone: "text-wz-red-3",
    };
  }
  if (activation.status !== "ACTIVE") {
    return { dot: "bg-wz-faint", note: "Deactivated", tone: "text-wz-fg-4" };
  }
  if (runs !== undefined && runs !== newest) {
    return {
      dot: "bg-wz-amber",
      note: `Active on v${runs} · v${newest} is newer`,
      tone: "text-wz-amber-2",
    };
  }
  return {
    dot: "bg-wz-green",
    note: runs === undefined ? "Active" : `Active · v${runs}`,
    tone: "text-wz-fg-4",
  };
};

/**
 * Turns a webhook or scheduled flow on and off per store, under the header's
 * activation button. Activation always uses the saved version.
 */
export function ActivationPopover({
  activations,
  canManage,
  flowId,
  isDirty,
  onChanged,
  onClose,
  organizationId,
  startsByItself,
  version,
  versionNumbers,
}: {
  activations: Activation[];
  canManage: boolean;
  flowId: string;
  isDirty: boolean;
  /** Called after any change, to reload the activations. */
  onChanged: () => Promise<unknown>;
  onClose: () => void;
  organizationId: string;
  /** Whether the trigger is a webhook or schedule; manual flows cannot be activated. */
  startsByItself: boolean;
  version: number;
  /** The version number of each saved version id. */
  versionNumbers: ReadonlyMap<string, number>;
}) {
  const stores = useStores(organizationId);
  const activeIds = new Set(
    activations
      .filter(({ status }) => status === "ACTIVE")
      .map((activation) => activation.storeId)
  );
  const options = (stores.data ?? []).filter(
    (store) => store.status === "CONNECTED" && !activeIds.has(store.id)
  );
  const [storeId, setStoreId] = useState("");
  const chosen = options.find(({ id }) => id === storeId) ?? options[0];
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [onClose]);

  const act = async (
    key: string,
    run: () => Promise<{ data: Activation | null }>,
    failure: string
  ) => {
    setBusy(key);
    try {
      const { data } = await run();
      if (data?.status === "FAILED") {
        toast.error(failure, { description: data.error ?? undefined });
      }
    } catch (cause) {
      toast.error(failure, {
        description: getApiErrorMessage(cause, "Try again in a moment."),
      });
    } finally {
      await onChanged().catch(() => undefined);
      setBusy(null);
    }
  };

  const activate = (target: string, name: string) =>
    act(
      `activate-${target}`,
      () => apiClient.flows.activations.activate({ flowId, storeId: target }),
      `Couldn't activate on ${name}`
    );

  const locked = !canManage || isDirty || busy !== null;

  return (
    <div className="absolute inset-x-0 top-[52px] h-0">
      <div
        aria-labelledby="act-title"
        className="wz-up bg-wz-raised border-wz-border absolute top-2 right-3 z-32 flex w-[380px] flex-col gap-3.5 rounded-[14px] border p-4 shadow-[0_24px_60px_-16px_color-mix(in_srgb,var(--wz-shadow)_70%,transparent)]"
        role="dialog"
      >
        <div className="flex flex-col gap-1">
          <span className="font-semibold" id="act-title">
            Activate this flow
          </span>
          <span className="text-wz-fg-3 text-[13px]">
            {startsByItself
              ? "An active flow runs on its trigger. Activation uses the saved version."
              : "A flow with a manual trigger runs only from Run…. Use a webhook or schedule trigger to activate it."}
          </span>
        </div>
        {isDirty && startsByItself ? (
          <div className="text-wz-amber-3 text-[13px]">
            Save your changes first; activation uses the saved version.
          </div>
        ) : null}
        {startsByItself && canManage ? (
          <>
            <div className="flex gap-2">
              <select
                aria-label="Store to activate on"
                className="border-wz-border bg-wz-panel text-wz-fg focus:border-wz-accent h-8 min-w-0 flex-1 rounded-[8px] border px-2 text-[13px] outline-0"
                disabled={options.length === 0}
                onChange={(event) => setStoreId(event.target.value)}
                value={chosen?.id ?? ""}
              >
                {options.length === 0 ? (
                  <option value="">No other connected store</option>
                ) : null}
                {options.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name}
                  </option>
                ))}
              </select>
              <Button
                aria-busy={busy === `activate-${chosen?.id}`}
                className="min-w-[104px]"
                disabled={locked || !chosen || version === 0}
                onClick={() => chosen && activate(chosen.id, chosen.name)}
                type="button"
              >
                {busy === `activate-${chosen?.id}` ? (
                  <span className="wz-swap inline-flex items-center gap-1.5">
                    <LoaderCircle className="animate-spin" />
                    Activating…
                  </span>
                ) : (
                  <span className="wz-swap">Activate v{version}</span>
                )}
              </Button>
            </div>
            {chosen?.environment === "PROD" ? (
              <span className="text-wz-red-3 -mt-2 text-xs">
                Production store. Real orders will be changed.
              </span>
            ) : null}
          </>
        ) : null}
        <div className="flex flex-col">
          <span className="text-wz-fg-4 pb-0.5 text-xs">Activations</span>
          {activations.length === 0 ? (
            <span className="text-wz-fg-4 py-2.5 text-[13px]">
              Not activated on any store yet.
            </span>
          ) : (
            <ul aria-label="Activations">
              {activations.map((activation) => {
                const runs = versionNumbers.get(activation.flowVersionId);
                const state = describe(activation, runs, version);
                const active = activation.status === "ACTIVE";
                const outdated =
                  active && runs !== undefined && runs !== version;
                return (
                  <li
                    className="border-wz-line-1 flex items-center gap-2.5 border-t px-0.5 py-2.5"
                    key={activation.id}
                  >
                    <span
                      className={cn(
                        "size-[7px] flex-none rounded-full",
                        state.dot
                      )}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-medium">
                        {activation.storeName}
                      </span>
                      <span className={cn("text-xs break-words", state.tone)}>
                        {state.note}
                      </span>
                    </span>
                    {canManage && active ? (
                      <Button
                        className="h-7 px-2 text-[12.5px]"
                        disabled={busy !== null}
                        onClick={() =>
                          act(
                            `off-${activation.storeId}`,
                            () =>
                              apiClient.flows.activations.deactivate({
                                flowId,
                                storeId: activation.storeId,
                              }),
                            `Couldn't deactivate on ${activation.storeName}`
                          )
                        }
                        type="button"
                        variant="ghost"
                      >
                        Deactivate
                      </Button>
                    ) : null}
                    {canManage && startsByItself && (!active || outdated) ? (
                      <Button
                        className="h-7 px-2.5 text-[12.5px]"
                        disabled={locked}
                        onClick={() =>
                          activate(activation.storeId, activation.storeName)
                        }
                        type="button"
                        variant="secondary"
                      >
                        {active ? `Update to v${version}` : "Activate again"}
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
