"use client";
import { Button, KeyRound, LoaderCircle, toast } from "@repo/design-system";
import { Skeleton } from "@repo/design-system/components/ui/skeleton";
import { Switch } from "@repo/design-system/components/ui/switch";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useRef, useState } from "react";
import type { Actor, PublicProfile } from "../lib/contracts";
import type { ManagementSettings } from "../server/settings";
import { request } from "./management-app";
import { ErrorNotice, Panel, TextField } from "./oms-ui";

type Group = "key" | "storage";
type Storage = NonNullable<ManagementSettings["storage"]>;

const MONO_INPUT = "h-[34px] font-mono text-[12.5px]";
const DANGER_GHOST = "text-wz-red-3 hover:text-wz-red-3 h-8 px-2";

function value(data: FormData, name: string) {
  return String(data.get(name) ?? "");
}

/** Replacement credentials, `null` to remove the saved ones, or `undefined` to keep them. */
function storageCredentials(data: FormData, clear: boolean) {
  const accessKeyId = value(data, "accessKeyId");
  const secretAccessKey = value(data, "secretAccessKey");
  const sessionToken = value(data, "sessionToken");
  if (!(accessKeyId || secretAccessKey || sessionToken)) {
    return clear ? null : undefined;
  }
  if (clear) {
    throw new Error("Clear the credential fields to remove saved credentials.");
  }
  if (!(accessKeyId && secretAccessKey)) {
    throw new Error("Enter both the access key ID and secret access key.");
  }
  return {
    accessKeyId,
    secretAccessKey,
    sessionToken: sessionToken || undefined,
  };
}

function storageUpdate(data: FormData, clearCredentials: boolean) {
  return {
    section: "storage",
    storage: {
      bucket: value(data, "bucket").trim(),
      credentials: storageCredentials(data, clearCredentials),
      endpoint: value(data, "endpoint").trim() || undefined,
      forcePathStyle: data.get("forcePathStyle") === "on",
      prefix: value(data, "prefix").trim(),
      region: value(data, "region").trim(),
    },
  };
}

function storageRows(storage: Storage | null): [string, string][] {
  if (!storage) {
    return [["Storage", "Not configured"]];
  }
  return [
    ["Bucket", storage.bucket],
    ["Key prefix", storage.prefix],
    ["Region", storage.region],
    ["Custom HTTPS endpoint", storage.endpoint || "Default"],
    ["Addressing", storage.forcePathStyle ? "Path-style" : "Virtual-hosted"],
    [
      "Credentials",
      storage.hasCredentials ? "•••••••• (stored)" : "Server AWS credentials",
    ],
  ];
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
  const [busy, setBusy] = useState<Group | "writes" | null>(null);
  const [error, setError] = useState<{ group: string; message: string }>();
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
    setError(undefined);
  }
  async function save(
    group: Group | "writes",
    update: Record<string, unknown>,
    version = editVersion
  ) {
    if (!settings || busy) {
      return;
    }
    setBusy(group);
    setError(undefined);
    try {
      const result = await request<ManagementSettings>("settings", {
        body: JSON.stringify({ target, update, version }),
        method: "POST",
      });
      client.setQueryData(queryKey, result);
      if (group !== "writes") {
        edit(null);
      }
      await client.invalidateQueries({ queryKey: ["oms-catalog"] });
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "Could not save settings.";
      toast.error("Could not save settings");
      setError({ group, message });
    } finally {
      setBusy(null);
    }
  }
  if (!settings) {
    return query.error ? (
      <ErrorNotice message={query.error.message} />
    ) : (
      <Skeleton className="h-64 w-full rounded-[12px]" />
    );
  }
  const errorFor = (group: string) =>
    error?.group === group ? <ErrorNotice message={error.message} /> : null;
  const cancel = () => {
    edit(null);
    query.refetch();
  };
  return (
    <>
      <Panel
        description={`Enable settings changes and commands on ${profile.name}.`}
        title="Write access"
      >
        <label
          className="text-wz-fg inline-flex items-center gap-2 self-start text-[13px] max-xl:min-h-10"
          htmlFor="oms-allow-writes"
        >
          <Switch
            checked={settings.writable}
            disabled={busy !== null || editing !== null}
            id="oms-allow-writes"
            onCheckedChange={(checked) =>
              save(
                "writes",
                { enabled: checked, section: "writes" },
                settings.version
              )
            }
          />
          Allow writes
          {busy === "writes" ? (
            <LoaderCircle
              aria-hidden="true"
              className="text-wz-fg-4 size-3.5 animate-spin"
            />
          ) : null}
        </label>
        {profile.safetyClass === "production" ? (
          <span className="text-wz-red-3 text-[12.5px]">
            Production environment. Commands change live orders.
          </span>
        ) : null}
        {errorFor("writes")}
      </Panel>
      <DataKeyCard
        busy={busy === "key"}
        cancel={cancel}
        editing={editing}
        error={errorFor("key")}
        hasKey={settings.hasEncryptionKey}
        onEdit={() => edit("key")}
        onRemove={() => {
          if (confirmRemove(`Remove the OMS data key for ${profile.name}?`)) {
            save("key", { key: null, section: "key" });
          }
        }}
        onSave={(key) => save("key", { key, section: "key" })}
      />
      <StorageCard
        busy={busy === "storage"}
        cancel={cancel}
        editing={editing}
        error={errorFor("storage")}
        onEdit={() => edit("storage")}
        onInvalid={(message) => setError({ group: "storage", message })}
        onRemove={() => {
          if (
            confirmRemove(`Remove object storage settings for ${profile.name}?`)
          ) {
            save("storage", { section: "storage", storage: null });
          }
        }}
        onSave={(update) => save("storage", update)}
        storage={settings.storage}
      />
      <p className="text-wz-fg-4 m-0 text-[12px]">
        Saved in the control database{" "}
        <span className="font-mono break-all">{settings.controlPath}</span> for{" "}
        {actor.email}.
      </p>
    </>
  );
}

function FormButtons({
  busy,
  cancel,
  remove,
}: {
  busy: boolean;
  cancel: () => void;
  remove?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {remove}
      <span className="flex-1" />
      <Button
        className="h-8 px-3"
        disabled={busy}
        onClick={cancel}
        type="button"
        variant="ghost"
      >
        Cancel
      </Button>
      <Button
        aria-busy={busy}
        className="h-8 min-w-24 px-3.5"
        disabled={busy}
        type="submit"
      >
        {busy ? (
          <LoaderCircle aria-hidden="true" className="animate-spin" />
        ) : null}
        {busy ? "Saving…" : "Save"}
      </Button>
    </div>
  );
}

function DataKeyCard({
  busy,
  cancel,
  editing,
  error,
  hasKey,
  onEdit,
  onRemove,
  onSave,
}: {
  busy: boolean;
  cancel: () => void;
  editing: Group | null;
  error: ReactNode;
  hasKey: boolean;
  onEdit: () => void;
  onRemove: () => void;
  onSave: (key: string) => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave(value(new FormData(event.currentTarget), "key"));
  }
  return (
    <Panel
      description="Used to encrypt and decrypt OMS secrets for this database."
      title="OMS data key"
    >
      {editing === "key" ? (
        <form className="flex flex-col gap-3.5" onSubmit={submit}>
          <TextField
            autoComplete="new-password"
            autoFocus
            className={MONO_INPUT}
            id="oms-data-key"
            label={hasKey ? "Replacement data key" : "Data key"}
            name="key"
            required
            type="password"
          />
          <FormButtons
            busy={busy}
            cancel={cancel}
            remove={
              hasKey ? (
                <Button
                  className={DANGER_GHOST}
                  disabled={busy}
                  onClick={onRemove}
                  type="button"
                  variant="ghost"
                >
                  Remove key
                </Button>
              ) : null
            }
          />
        </form>
      ) : (
        <div className="flex items-center gap-2.5">
          <span className="bg-wz-subtle border-wz-line-2 text-wz-fg-4 flex h-[34px] flex-1 items-center gap-2 rounded-[8px] border px-2.5 font-mono text-[12.5px] max-xl:h-10">
            <KeyRound aria-hidden="true" className="size-3.5" />
            {hasKey ? "Stored" : "Not set"}
          </span>
          <Button
            className="h-8 px-3"
            disabled={editing !== null}
            onClick={onEdit}
            type="button"
            variant="secondary"
          >
            {hasKey ? "Replace" : "Add key"}
          </Button>
        </div>
      )}
      {error}
    </Panel>
  );
}

function StorageCard({
  busy,
  cancel,
  editing,
  error,
  onEdit,
  onInvalid,
  onRemove,
  onSave,
  storage,
}: {
  busy: boolean;
  cancel: () => void;
  editing: Group | null;
  error: ReactNode;
  onEdit: () => void;
  onInvalid: (message: string) => void;
  onRemove: () => void;
  onSave: (update: Record<string, unknown>) => void;
  storage: Storage | null;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [pathStyle, setPathStyle] = useState(storage?.forcePathStyle ?? false);
  function send(clearCredentials: boolean) {
    if (!form.current) {
      return;
    }
    const data = new FormData(form.current);
    data.set("forcePathStyle", pathStyle ? "on" : "");
    try {
      onSave(storageUpdate(data, clearCredentials));
    } catch (cause) {
      onInvalid(
        cause instanceof Error ? cause.message : "Invalid credentials."
      );
    }
  }
  const editingStorage = editing === "storage";
  return (
    <Panel
      action={
        editingStorage ? null : (
          <Button
            className="h-8 px-3"
            disabled={editing !== null}
            onClick={() => {
              setPathStyle(storage?.forcePathStyle ?? false);
              onEdit();
            }}
            type="button"
            variant="secondary"
          >
            {storage ? "Edit" : "Configure"}
          </Button>
        )
      }
      description="Used to download original files stored in S3 or R2 for this database."
      title="Object storage"
    >
      {editingStorage ? (
        <form
          className="flex flex-col gap-3.5"
          onSubmit={(event) => {
            event.preventDefault();
            send(false);
          }}
          ref={form}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              className={MONO_INPUT}
              defaultValue={storage?.bucket}
              id="oms-bucket"
              label="Bucket"
              name="bucket"
              required
            />
            <TextField
              className={MONO_INPUT}
              defaultValue={storage?.prefix}
              id="oms-prefix"
              label="Key prefix"
              name="prefix"
              required
            />
            <TextField
              className={MONO_INPUT}
              defaultValue={storage?.region}
              id="oms-region"
              label="Region"
              name="region"
              required
            />
            <TextField
              className={MONO_INPUT}
              defaultValue={storage?.endpoint}
              id="oms-endpoint"
              label="Custom HTTPS endpoint (optional)"
              name="endpoint"
              type="url"
            />
            <TextField
              autoComplete="new-password"
              className={MONO_INPUT}
              id="oms-access-key"
              label="Access key ID"
              name="accessKeyId"
              placeholder={storage?.hasCredentials ? "Keep the stored key" : ""}
              type="password"
            />
            <TextField
              autoComplete="new-password"
              className={MONO_INPUT}
              id="oms-secret-key"
              label="Secret access key"
              name="secretAccessKey"
              placeholder={
                storage?.hasCredentials
                  ? "Leave blank to keep the stored secret"
                  : ""
              }
              type="password"
            />
            <TextField
              autoComplete="new-password"
              className={MONO_INPUT}
              description={
                storage?.hasCredentials
                  ? "Leave all three blank to keep the saved credentials."
                  : "Leave all three blank to use the server’s AWS credentials."
              }
              id="oms-session-token"
              label="Session token (optional)"
              name="sessionToken"
              type="password"
            />
          </div>
          <label
            className="text-wz-fg inline-flex items-center gap-2 self-start text-[13px] max-xl:min-h-10"
            htmlFor="oms-path-style"
          >
            <Switch
              checked={pathStyle}
              id="oms-path-style"
              onCheckedChange={setPathStyle}
            />
            Use path-style addressing
          </label>
          <FormButtons
            busy={busy}
            cancel={cancel}
            remove={
              <>
                {storage?.hasCredentials ? (
                  <Button
                    className={DANGER_GHOST}
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirmRemove("Remove the saved storage credentials?")
                      ) {
                        send(true);
                      }
                    }}
                    type="button"
                    variant="ghost"
                  >
                    Remove saved credentials
                  </Button>
                ) : null}
                {storage ? (
                  <Button
                    className={DANGER_GHOST}
                    disabled={busy}
                    onClick={onRemove}
                    type="button"
                    variant="ghost"
                  >
                    Remove storage
                  </Button>
                ) : null}
              </>
            }
          />
        </form>
      ) : (
        <dl className="m-0 flex flex-col">
          {storageRows(storage).map(([label, text]) => (
            <div
              className="border-wz-line-1 grid grid-cols-[170px_minmax(0,1fr)] gap-2.5 border-t py-2 text-[13px]"
              key={label}
            >
              <dt className="text-wz-fg-4">{label}</dt>
              <dd className="text-wz-fg-2 m-0 font-mono text-[12.5px] break-all">
                {text}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {error}
    </Panel>
  );
}
