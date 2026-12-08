"use client";
import {
  Button,
  Download,
  InlineAlert,
  LoaderCircle,
  toast,
} from "@repo/design-system";
import { Input } from "@repo/design-system/components/ui/input";
import { Masonry } from "@repo/design-system/components/ui/masonry";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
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
import {
  StoreConnectionDrawer,
  type StoreSummary,
} from "./store-connection-drawer";

const CONTENT_DISPOSITION_FILENAME = /filename="([^"]+)"/;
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
  const [drawer, setDrawer] = useState<"create" | StoreSummary | null>(null);
  const catalog = useQuery({
    queryFn: ({ signal }) =>
      request<{ stores: StoreSummary[] }>(
        `bridge?${new URLSearchParams({
          resource: "stores",
          profileId: profile.id,
          revision: String(profile.revision),
        })}`,
        { signal }
      ),
    queryKey: ["oms", profile.id, profile.revision, "store-catalog"],
  });
  const stores = catalog.data?.stores ?? [];
  const store = stores.find((row) => row.id === selected);
  const writable =
    profile.writable && profile.capabilities.includes("settings:write");
  return (
    <Panel
      description="Manage Shopify connections for your OMS accounts."
      title="Store credentials"
    >
      {catalog.error ? <ErrorNotice message={catalog.error.message} /> : null}
      <ChoiceSelect
        choices={stores.map((row) => ({
          label: `${row.name} · ${row.shopDomain} · ${row.accountId}`,
          value: row.id,
        }))}
        id="store-credential"
        label="Store"
        onValueChange={setSelected}
        placeholder={catalog.isPending ? "Loading stores…" : "Select store"}
        value={selected}
      />
      <div className="flex flex-wrap gap-2">
        <Button disabled={!writable} onClick={() => setDrawer("create")}>
          Add store connection
        </Button>
        <Button
          disabled={!store}
          onClick={() => store && setDrawer(store)}
          variant="secondary"
        >
          Edit store
        </Button>
      </div>
      {drawer !== null && (
        <StoreConnectionDrawer
          onClose={() => {
            setDrawer(null);
            setDirty(false);
          }}
          profile={profile}
          setDirty={setDirty}
          store={drawer === "create" ? undefined : drawer}
        />
      )}
      {profile.writable ? null : <WritesNote profileId={profile.id} />}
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
