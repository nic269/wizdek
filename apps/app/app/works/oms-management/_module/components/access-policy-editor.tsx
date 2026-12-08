"use client";
import { Button } from "@repo/design-system";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { AccessPolicy } from "../lib/access-policy";
import { type Actor, type PublicProfile, queryKey } from "../lib/contracts";
import { request } from "./management-app";
import { ErrorNotice, Panel, WritesNote } from "./oms-ui";

export function AccessPolicyEditor({
  actor,
  profile,
  setDirty,
}: {
  actor: Actor;
  profile: PublicProfile;
  setDirty: (dirty: boolean) => void;
}) {
  const target = { profileId: profile.id, revision: profile.revision };
  const key = queryKey(actor.id, target, "global", "access-policy");
  const cache = useQueryClient();
  const [draft, setDraft] = useState<AccessPolicy | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      request<AccessPolicy>(
        `access-policy?profileId=${profile.id}&revision=${profile.revision}`,
        { signal }
      ),
    enabled: !(draft || busy),
    refetchOnWindowFocus: false,
    retry: false,
  });
  const state = draft ?? query.data;
  const writable =
    profile.writable && profile.capabilities.includes("settings:write");
  async function reload() {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await query.refetch({ throwOnError: true });
      setDraft(null);
      setDirty(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!state) {
      return;
    }
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await cache.cancelQueries({ queryKey: key });
      const saved = await request<AccessPolicy>("access-policy", {
        method: "POST",
        body: JSON.stringify({
          ...target,
          ips: state.ips,
          exceptions: state.exceptions,
          version: state.version,
        }),
      });
      cache.setQueryData(key, saved);
      setDraft(null);
      setDirty(false);
      setMessage(`Applied to ${profile.name}.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel
      description={`Changes apply to ${profile.name} when you save.`}
      title="OMS access policy"
    >
      {state ? (
        <>
          {!state.applied && (
            <ErrorNotice message="The policy files contain changes that have not been applied." />
          )}
          {(["ips", "exceptions"] as const).map((field) => (
            <label className="flex flex-col gap-1.5 text-sm" key={field}>
              {field === "ips" ? "IP whitelist" : "API exceptions"}
              <span className="text-wz-fg-4 text-xs">
                {field === "ips"
                  ? "One IP or CIDR per line. Add a note after #."
                  : "One METHOD /path per line. Use * for all methods or a trailing /* for subpaths. Removing Management API exceptions can restrict Wizdek access."}
              </span>
              <textarea
                className="border-wz-line-2 bg-wz-inset rounded-lg border p-3 font-mono text-sm"
                onChange={(event) => {
                  const next = { ...state, [field]: event.target.value };
                  const dirty =
                    next.ips !== query.data?.ips ||
                    next.exceptions !== query.data?.exceptions;
                  setDraft(dirty ? next : null);
                  setDirty(dirty);
                  setMessage("");
                  setError("");
                }}
                readOnly={!writable || busy}
                rows={field === "ips" ? 5 : 8}
                spellCheck={false}
                value={state[field]}
              />
            </label>
          ))}
          {!state.ips
            .split("\n")
            .some((line) => line.split("#")[0]?.trim()) && (
            <p className="text-sm">
              An empty whitelist blocks site access for every IP. Only API
              exceptions will be reachable.
            </p>
          )}
          {!writable && <WritesNote profileId={profile.id} />}
        </>
      ) : null}
      {query.isPending ? <p>Loading access policy…</p> : null}
      {error || query.error ? (
        <ErrorNotice message={error || query.error?.message || ""} />
      ) : null}
      {message ? <p role="status">{message}</p> : null}
      <div className="flex flex-wrap gap-2">
        {state && writable ? (
          <Button disabled={busy || (!draft && state.applied)} onClick={save}>
            Save and apply
          </Button>
        ) : null}
        <Button
          disabled={busy || query.isFetching}
          onClick={reload}
          variant="secondary"
        >
          {draft ? "Discard edits and reload" : "Reload server version"}
        </Button>
      </div>
    </Panel>
  );
}
