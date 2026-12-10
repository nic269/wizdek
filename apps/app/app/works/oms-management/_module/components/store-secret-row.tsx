"use client";
import { Button, CopyAction, Input, Lock } from "@repo/design-system";
import type { ReactNode } from "react";
import type { PublicProfile } from "../lib/contracts";
import { request } from "./management-app";
import type { StoreSummary } from "./store-connection-drawer";

type Field = "token" | "signature";
async function copySecret(
  profile: PublicProfile,
  store: StoreSummary,
  field: Field
) {
  const load = async () => {
    const { secret } = await request<{ secret: string | null }>("bridge", {
      method: "POST",
      body: JSON.stringify({
        profileId: profile.id,
        revision: profile.revision,
        accountId: store.accountId,
        payload: { storeId: store.id },
        action: `shopify.${field}.reveal`,
      }),
    });
    if (!secret) {
      throw new Error("No saved value for this store.");
    }
    return secret;
  };
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/plain": load().then(
          (value) => new Blob([value], { type: "text/plain" })
        ),
      }),
    ]);
  } else {
    await navigator.clipboard.writeText(await load());
  }
}

export function StoreSecretRow({
  profile,
  store,
  field,
  replacing,
  value,
  onChange,
  onReplace,
  onKeep,
  children,
  disabled,
}: {
  profile: PublicProfile;
  store: StoreSummary;
  field: Field;
  replacing: boolean;
  value: string;
  onChange: (value: string) => void;
  onReplace: () => void;
  onKeep: () => void;
  children?: ReactNode;
  disabled?: boolean;
}) {
  const token = field === "token";
  const label = token ? "Access token" : "Webhook signature";
  const saved = token ? store.hasAccessToken : store.hasWebhookSignature;
  const writable =
    profile.writable && profile.capabilities.includes("settings:write");
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium">{label}</span>
      {replacing ? (
        <>
          <div className="wz-up flex gap-1.5">
            <Input
              aria-label={label}
              autoComplete="new-password"
              autoFocus
              className="h-9 min-w-0 flex-1 font-mono text-[12.5px]"
              disabled={disabled}
              onChange={(e) => onChange(e.target.value)}
              placeholder={`Paste ${label.toLowerCase()}`}
              type="password"
              value={value}
            />
            <Button
              aria-label={`Keep current ${label.toLowerCase()}`}
              className="h-9"
              onClick={onKeep}
              variant="ghost"
            >
              Keep current
            </Button>
          </div>
          {children}
        </>
      ) : (
        <div className="flex gap-1.5">
          <span className="bg-wz-panel border-wz-line-2 text-wz-fg-3 flex h-[34px] min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-[8px] border px-2.5 font-mono text-[12.5px] max-xl:h-10">
            <Lock className="size-3.5 shrink-0" />
            {saved ? "••••••••••••" : "Not set"}
          </span>
          {Boolean(saved) &&
            profile.capabilities.includes("secrets:reveal") && (
              <CopyAction
                className="h-[34px] min-w-[84px] max-xl:h-10"
                label={`Copy ${label.toLowerCase()}`}
                onCopy={() => copySecret(profile, store, field)}
                pendingLabel="Copying…"
                variant="secondary"
              />
            )}
          {Boolean(writable) && (
            <Button
              aria-label={`Replace ${label.toLowerCase()}`}
              className="h-[34px]"
              onClick={onReplace}
              variant="secondary"
            >
              Replace
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
