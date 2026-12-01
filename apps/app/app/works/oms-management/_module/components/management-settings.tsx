"use client";
import { Button, notifyAction } from "@repo/design-system";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import type { Actor, PublicProfile } from "../lib/contracts";
import type { ManagementSettings } from "../server/settings";
import { request } from "./management-app";
import { CheckboxField, ErrorNotice, Panel, TextField } from "./oms-ui";

type Group = "writes" | "key" | "storage";
function value(data: FormData, name: string) {
  return String(data.get(name) ?? "");
}

function storageCredentials(data: FormData) {
  const accessKeyId = value(data, "accessKeyId");
  const secretAccessKey = value(data, "secretAccessKey");
  const sessionToken = value(data, "sessionToken");
  if (!(accessKeyId || secretAccessKey || sessionToken)) {
    return data.has("clearCredentials") ? null : undefined;
  }
  if (!(accessKeyId && secretAccessKey)) {
    throw new Error("Enter both the access key ID and secret access key.");
  }
  if (data.has("clearCredentials")) {
    throw new Error("Choose either replacement credentials or removal.");
  }
  return {
    accessKeyId,
    secretAccessKey,
    sessionToken: sessionToken || undefined,
  };
}
function describeStorage(storage: ManagementSettings["storage"]) {
  return storage
    ? `${storage.bucket}/${storage.prefix} · ${storage.region}`
    : "Storage not configured";
}
function confirmRemove(message: string) {
  const ask = window.confirm.bind(window);
  return ask(message);
}
export function ConnectionSettings({
  actor,
  profile,
  setDirty,
}: {
  actor: Actor;
  profile: PublicProfile;
  setDirty: (dirty: boolean) => void;
}) {
  const client = useQueryClient();
  const [editing, setEditing] = useState<Group | null>(null);
  const [editVersion, setEditVersion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const target = { profileId: profile.id, revision: profile.revision };
  const queryKey = [
    "oms-management-settings",
    actor.id,
    profile.id,
    profile.revision,
  ];
  const query = useQuery({
    queryFn: ({ signal }) =>
      request<ManagementSettings>(
        `settings?profileId=${encodeURIComponent(profile.id)}&revision=${profile.revision}`,
        { signal }
      ),
    queryKey,
    refetchOnWindowFocus: !editing,
  });
  const settings = query.data;
  function edit(group: Group | null) {
    setEditVersion(group && settings ? settings.version : "");
    setEditing(group);
    setDirty(group !== null);
    setError("");
  }
  async function save(update: Record<string, unknown>) {
    if (!settings || busy) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await notifyAction(
        request<ManagementSettings>("settings", {
          body: JSON.stringify({ target, update, version: editVersion }),
          method: "POST",
        }),
        {
          error: () => "Could not save settings",
          loading: "Saving settings…",
          success: "Settings saved",
        }
      );
      client.setQueryData(queryKey, result);
      edit(null);
      await client.invalidateQueries({ queryKey: ["oms-catalog"] });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save settings."
      );
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (editing === "writes") {
      save({ enabled: data.has("writes"), section: "writes" });
    } else if (editing === "key") {
      save({ key: value(data, "key"), section: "key" });
    } else if (editing === "storage") {
      let credentials: ReturnType<typeof storageCredentials>;
      try {
        credentials = storageCredentials(data);
      } catch (cause) {
        setError(
          cause instanceof Error ? cause.message : "Invalid credentials."
        );
        return;
      }
      save({
        section: "storage",
        storage: {
          bucket: value(data, "bucket").trim(),
          credentials,
          endpoint: value(data, "endpoint").trim() || undefined,
          forcePathStyle: data.has("forcePathStyle"),
          prefix: value(data, "prefix").trim(),
          region: value(data, "region").trim(),
        },
      });
    }
  }
  if (!settings) {
    return query.error ? (
      <ErrorNotice message={query.error.message} />
    ) : (
      <p role="status">Loading settings…</p>
    );
  }
  const { storage } = settings;
  function actions(group: Group) {
    return (
      <Button
        disabled={editing !== null || busy}
        onClick={() => edit(group)}
        size="sm"
        type="button"
        variant="outline"
      >
        Edit
      </Button>
    );
  }
  function buttons(group: Group, removable: boolean) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} type="submit">
          Save
        </Button>
        <Button
          disabled={busy}
          onClick={() => {
            edit(null);
            query.refetch();
          }}
          type="button"
          variant="outline"
        >
          Cancel
        </Button>
        {removable ? (
          <Button
            disabled={busy}
            onClick={() => {
              if (
                confirmRemove(
                  `Remove ${group === "key" ? "the OMS data key" : "object storage settings"} for ${profile.name}?`
                )
              ) {
                save(
                  group === "key"
                    ? { key: null, section: "key" }
                    : { section: "storage", storage: null }
                );
              }
            }}
            type="button"
            variant="outline"
          >
            Remove
          </Button>
        ) : null}
      </div>
    );
  }
  return (
    <section
      aria-label="OMS Management settings"
      className="grid max-w-3xl gap-4"
    >
      <dl className="grid gap-2 text-sm">
        <div>
          <dt className="font-medium">Owner</dt>
          <dd>{actor.email}</dd>
        </div>
        <div>
          <dt className="font-medium">Control database</dt>
          <dd className="font-mono text-xs break-all">
            {settings.controlPath}
          </dd>
        </div>
      </dl>
      {error ? <ErrorNotice message={error} /> : null}
      <Panel action={actions("writes")} title="Write access">
        {editing === "writes" ? (
          <form className="grid gap-4" onSubmit={submit}>
            <CheckboxField
              defaultChecked={settings.writable}
              description={`Enable settings changes and commands on ${profile.name}.`}
              id="oms-allow-writes"
              label="Allow writes"
              name="writes"
            />
            {buttons("writes", false)}
          </form>
        ) : (
          <span>
            {settings.writable ? "Writes allowed" : "Writes disabled"}
          </span>
        )}
      </Panel>
      <Panel
        action={actions("key")}
        description="Used to encrypt and decrypt OMS secrets for this database."
        title="OMS data key"
      >
        {editing === "key" ? (
          <form className="grid gap-4" onSubmit={submit}>
            <TextField
              autoComplete="new-password"
              id="oms-data-key"
              label={
                settings.hasEncryptionKey ? "Replacement data key" : "Data key"
              }
              name="key"
              required
              type="password"
            />
            {buttons("key", settings.hasEncryptionKey)}
          </form>
        ) : (
          <span>
            {settings.hasEncryptionKey
              ? "Key configured"
              : "Key not configured"}
          </span>
        )}
      </Panel>
      <Panel
        action={actions("storage")}
        description="Used to download original files stored in S3 or R2 for this database."
        title="Object storage"
      >
        {editing === "storage" ? (
          <form className="grid gap-4" onSubmit={submit}>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                defaultValue={storage?.bucket}
                id="oms-bucket"
                label="Bucket"
                name="bucket"
                required
              />
              <TextField
                defaultValue={storage?.prefix}
                id="oms-prefix"
                label="Key prefix"
                name="prefix"
                required
              />
              <TextField
                defaultValue={storage?.region}
                id="oms-region"
                label="Region"
                name="region"
                required
              />
              <TextField
                defaultValue={storage?.endpoint}
                id="oms-endpoint"
                label="Custom HTTPS endpoint (optional)"
                name="endpoint"
                type="url"
              />
            </div>
            <CheckboxField
              defaultChecked={storage?.forcePathStyle ?? false}
              id="oms-path-style"
              label="Use path-style addressing"
              name="forcePathStyle"
            />
            <fieldset className="grid gap-3">
              <legend className="mb-2 font-medium">Storage credentials</legend>
              <p className="text-muted-foreground text-sm">
                {storage?.hasCredentials
                  ? "Leave blank to keep the saved credentials."
                  : "Leave blank to use the server’s AWS credentials."}
              </p>
              <TextField
                autoComplete="new-password"
                id="oms-access-key"
                label="Access key ID"
                name="accessKeyId"
                type="password"
              />
              <TextField
                autoComplete="new-password"
                id="oms-secret-key"
                label="Secret access key"
                name="secretAccessKey"
                type="password"
              />
              <TextField
                autoComplete="new-password"
                id="oms-session-token"
                label="Session token (optional)"
                name="sessionToken"
                type="password"
              />
              {storage?.hasCredentials ? (
                <CheckboxField
                  id="oms-clear-credentials"
                  label="Remove saved credentials"
                  name="clearCredentials"
                />
              ) : null}
            </fieldset>
            {buttons("storage", Boolean(storage))}
          </form>
        ) : (
          <span>{describeStorage(storage)}</span>
        )}
      </Panel>
    </section>
  );
}
