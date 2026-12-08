"use client";
import {
  Button,
  Clock,
  Download,
  InlineAlert,
  LoaderCircle,
  toast,
} from "@repo/design-system";
import { Input } from "@repo/design-system/components/ui/input";
import { Masonry } from "@repo/design-system/components/ui/masonry";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { PublicProfile } from "../lib/contracts";
import { AccountSelect } from "./account-select";
import { request } from "./management-app";
import {
  ChoiceSelect,
  ErrorNotice,
  Panel,
  TextField,
  WritesNote,
} from "./oms-ui";
import { OperationButton, OperationHistory } from "./operation-controls";

type Row = Record<string, unknown>;

const CONTENT_DISPOSITION_FILENAME = /filename="([^"]+)"/;
const REVEAL_SECONDS = 15;
const MONO_INPUT = "h-9 font-mono text-[12.5px]";
const WIDE_BUTTON = "h-8 min-w-[170px] px-3.5";

export function BusinessTools({
  profile,
  setDirty,
}: {
  profile: PublicProfile;
  setDirty: (dirty: boolean) => void;
}) {
  return (
    <>
      {profile.hasApi ? null : (
        <InlineAlert title="Business commands need the OMS API." tone="info">
          Add the OMS API in Connection settings to review fraud risk.
          Credentials and documents use the selected database and storage.
        </InlineAlert>
      )}
      <Masonry className="gap-4 lg:grid-cols-2">
        <StoreCredentials profile={profile} setDirty={setDirty} />
        <FraudReview profile={profile} />
        <DocumentTools profile={profile} />
      </Masonry>
      <OperationHistory profile={profile} />
    </>
  );
}

function StoreCredentials({
  profile,
  setDirty,
}: {
  profile: PublicProfile;
  setDirty: (dirty: boolean) => void;
}) {
  const [selected, setSelected] = useState("");
  const [signature, setSignature] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [left, setLeft] = useState(REVEAL_SECONDS);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const catalog = useQuery({
    queryFn: ({ signal }) =>
      request<{
        data: {
          shopify: { apps: Row[]; stores: Row[]; settings: Row[] };
          jobs: Row[];
        };
      }>(
        `bridge?${new URLSearchParams({
          profileId: profile.id,
          revision: String(profile.revision),
        })}`,
        { signal }
      ),
    queryKey: ["oms", profile.id, profile.revision, "bridge-catalog"],
  });
  useEffect(() => {
    if (secret === null) {
      return;
    }
    setLeft(REVEAL_SECONDS);
    const started = Date.now();
    const timer = setInterval(() => {
      const remaining =
        REVEAL_SECONDS - Math.floor((Date.now() - started) / 1000);
      if (remaining <= 0) {
        setSecret(null);
      } else {
        setLeft(remaining);
      }
    }, 250);
    return () => clearInterval(timer);
  }, [secret]);
  const stores = catalog.data?.data.shopify.stores ?? [];
  const store = stores.find((row) => row.id === selected);
  const canReveal = profile.capabilities.includes("secrets:reveal");
  async function reveal(action: string) {
    setError("");
    setSecret(null);
    setBusy(action);
    try {
      const result = await request<{ secret: string | null }>("bridge", {
        body: JSON.stringify({
          accountId: store?.accountId,
          action,
          payload: { storeId: selected },
          profileId: profile.id,
          revision: profile.revision,
        }),
        method: "POST",
      });
      setSecret(result.secret ?? "No secret stored.");
    } catch (e) {
      toast.error("Could not retrieve credential");
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  return (
    <Panel
      description="Secrets are revealed only after an explicit audited request, and hidden again after 15 seconds."
      title="Store credentials"
    >
      {catalog.error ? <ErrorNotice message={catalog.error.message} /> : null}
      <ChoiceSelect
        choices={stores.map((row) => ({
          label: `${String(row.name)} · ${String(row.shopDomain)}`,
          value: String(row.id),
        }))}
        id="store-credential"
        label="Store"
        onValueChange={(value) => {
          setSecret(null);
          setSelected(value);
        }}
        placeholder={catalog.isPending ? "Loading stores…" : "Select store"}
        value={selected}
      />
      {secret === null ? null : (
        <div className="wz-up bg-wz-inset border-wz-border flex flex-col gap-2 rounded-[10px] border p-3">
          <code className="text-wz-fg font-mono text-[12.5px] break-all">
            {secret}
          </code>
          <span className="text-wz-amber-2 flex items-center gap-2 text-[12px]">
            <Clock aria-hidden="true" className="size-3.5" />
            <span>
              Hidden again in {left} s · this reveal is in the audit log
            </span>
            <span className="flex-1" />
            <button
              className="text-wz-accent-2 hover:text-wz-accent-3 border-0 bg-transparent p-0 text-[12.5px]"
              onClick={() => setSecret(null)}
              type="button"
            >
              Hide now
            </button>
          </span>
        </div>
      )}
      {store ? (
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["shopify.token.reveal", "Reveal access token"],
              ["shopify.signature.reveal", "Reveal webhook signature"],
            ] as const
          ).map(([action, label]) => (
            <Button
              aria-busy={busy === action}
              className={WIDE_BUTTON}
              disabled={!canReveal || busy !== null}
              key={action}
              onClick={() => reveal(action)}
              type="button"
              variant="secondary"
            >
              {busy === action ? (
                <>
                  <LoaderCircle aria-hidden="true" className="animate-spin" />
                  Recording request…
                </>
              ) : (
                label
              )}
            </Button>
          ))}
        </div>
      ) : null}
      {error ? <ErrorNotice message={error} /> : null}
      {store ? (
        <div className="border-wz-line-1 flex flex-col gap-3.5 border-t pt-3.5">
          <TextField
            autoComplete="new-password"
            description="Empty value clears the signature after confirmation."
            id="webhook-signature"
            label="Replace webhook signature"
            onChange={(e) => {
              setSignature(e.target.value);
              setDirty(true);
            }}
            type="password"
            value={signature}
          />
          <div className="flex flex-wrap items-center gap-3">
            <OperationButton
              accountId={String(store.accountId)}
              action="shopify.signature.update"
              expectedVersion={String(store.updatedAt)}
              label="Review signature change"
              onComplete={() => {
                setSignature("");
                setDirty(false);
              }}
              payload={{ signature, storeId: selected }}
              profile={profile}
              variant="outline"
            />
            {profile.writable ? null : <WritesNote profileId={profile.id} />}
          </div>
        </div>
      ) : null}
    </Panel>
  );
}

function FraudReview({ profile }: { profile: PublicProfile }) {
  const [account, setAccount] = useState("");
  const [orderId, setOrderId] = useState("");
  const [risk, setRisk] = useState("LOW");
  return (
    <Panel
      description="Only orders currently in Fraud Check can be reviewed. The preview shows the current record before confirmation."
      title="Review fraud risk"
    >
      <AccountSelect
        id="fraud-account"
        onValueChange={setAccount}
        profile={profile}
        value={account}
      />
      <div className="grid grid-cols-[minmax(0,1fr)_140px] items-end gap-2">
        <TextField
          className={MONO_INPUT}
          id="fraud-order"
          label="OMS order ID"
          onChange={(e) => setOrderId(e.target.value)}
          placeholder="OMS order ID"
          value={orderId}
        />
        <ChoiceSelect
          choices={[
            { label: "Low risk", value: "LOW" },
            { label: "Medium risk", value: "MEDIUM" },
            { label: "High risk", value: "HIGH" },
          ]}
          id="fraud-risk"
          label="Reviewed risk"
          onValueChange={setRisk}
          value={risk}
        />
      </div>
      <div className="flex">
        <OperationButton
          accountId={account}
          action="fraud.review"
          disabled={!(account && orderId.trim())}
          expectedVersion={null}
          label="Preview fraud review"
          payload={{ orderId: orderId.trim(), riskLevel: risk }}
          profile={profile}
          variant="outline"
        />
      </div>
      {profile.writable ? null : <WritesNote profileId={profile.id} />}
    </Panel>
  );
}

function DocumentTools({ profile }: { profile: PublicProfile }) {
  const [account, setAccount] = useState("");
  const [id, setId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    setError("");
    try {
      await downloadFile();
    } catch (e) {
      toast.error("Could not download the file");
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function downloadFile() {
    const response = await fetch("/works/oms-management/api/bridge", {
      body: JSON.stringify({
        accountId: account,
        action: "download.original",
        payload: { id: id.trim() },
        profileId: profile.id,
        revision: profile.revision,
      }),
      headers: { "content-type": "application/json", "x-oms-action": "1" },
      method: "POST",
    });
    if (!response.ok) {
      const result = await response.json();
      throw new Error(result.error?.message ?? "Download failed.");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download =
      response.headers
        .get("content-disposition")
        ?.match(CONTENT_DISPOSITION_FILENAME)?.[1] ?? "oms-document";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <Panel
      description="Downloads use the selected database and storage and are recorded in the management audit log."
      title="Retrieve original import file"
    >
      <AccountSelect
        id="document-account"
        onValueChange={setAccount}
        profile={profile}
        value={account}
      />
      <Input
        aria-label="Workflow run ID"
        className={MONO_INPUT}
        id="document-id"
        onChange={(event) => setId(event.target.value)}
        placeholder="Workflow run ID, like 88412"
        value={id}
      />
      {error ? (
        <span className="text-wz-red-3 text-[12.5px]">{error}</span>
      ) : null}
      <div className="flex">
        <Button
          aria-busy={busy}
          className={WIDE_BUTTON}
          disabled={busy || !account || !id.trim()}
          onClick={download}
          type="button"
          variant="secondary"
        >
          {busy ? (
            <LoaderCircle aria-hidden="true" className="animate-spin" />
          ) : (
            <Download aria-hidden="true" />
          )}
          {busy ? "Retrieving…" : "Download original"}
        </Button>
      </div>
    </Panel>
  );
}
