"use client";
import {
  Button,
  Eye,
  Input,
  LoaderCircle,
  Lock,
  notifyAction,
  X,
} from "@repo/design-system";
import { Field, FieldLabel } from "@repo/design-system/components/ui/field";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { type FormEvent, useState } from "react";
import type { PublicProfile, SafetyClass } from "../lib/contracts";
import { request } from "./management-app";
import { ChoiceSelect, ErrorNotice } from "./oms-ui";

export function AddConnection({
  profiles,
  onClose,
  onSaved,
  onDirty,
}: {
  profiles: PublicProfile[];
  onClose: () => void;
  onSaved: (profileId?: string) => void;
  onDirty: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [enteredOrigin, setEnteredOrigin] = useState<string | null>(null);
  const [apiOpen, setApiOpen] = useState(false);
  const [apiToken, setApiToken] = useState("");
  const [environment, setEnvironment] = useState<SafetyClass | "">("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const origins = new Set(
    profiles
      .filter(
        (profile) => profile.enabled && profile.safetyClass === environment
      )
      .flatMap((profile) => (profile.apiOrigin ? [profile.apiOrigin] : []))
  );
  const knownOrigin = origins.size === 1 ? [...origins][0] : "";
  const apiOrigin = enteredOrigin ?? (apiOpen ? (knownOrigin ?? "") : "");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!environment) {
      setError("Choose the environment for this database.");
      return;
    }
    if (Boolean(apiOrigin.trim()) !== Boolean(apiToken.trim())) {
      setError(
        "Enter both the API URL and service token, or leave both empty."
      );
      return;
    }
    setBusy(true);
    try {
      const result = await notifyAction(
        request<{ profile: PublicProfile }>("profiles", {
          body: JSON.stringify({
            action: "save-url",
            data: {
              environment,
              name,
              url,
              ...(apiOrigin.trim()
                ? { api: { origin: apiOrigin.trim(), token: apiToken.trim() } }
                : {}),
            },
          }),
          method: "POST",
        }),
        {
          error: () => "Could not save the connection",
          loading: "Testing connection…",
          success: "Connection saved",
        }
      );
      setUrl("");
      setApiToken("");
      setSavedId(result.profile.id);
      setOpen(false);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save the connection."
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      onOpenChange={(next) => {
        if (!(next || busy)) {
          setOpen(false);
        }
      }}
      onOpenChangeComplete={(shown) => {
        if (!shown) {
          if (savedId) {
            onSaved(savedId);
          } else {
            onClose();
          }
        }
      }}
      open={open}
    >
      <SheetContent
        className="w-[min(440px,calc(100vw-16px))] gap-0 p-0 sm:max-w-none"
        showCloseButton={false}
        side="right"
      >
        <form
          className="flex min-h-0 flex-1 flex-col"
          onChange={onDirty}
          onSubmit={submit}
        >
          <div className="border-border flex items-center border-b px-5 py-[18px]">
            <div className="flex-1">
              <SheetTitle className="text-base font-semibold">
                Add a connection
              </SheetTitle>
              <SheetDescription className="text-muted-foreground text-xs">
                We test the connection and check OMS features before saving.
              </SheetDescription>
            </div>
            <Button
              aria-label="Close"
              disabled={busy}
              onClick={() => setOpen(false)}
              size="icon-sm"
              type="button"
              variant="ghost"
            >
              <X />
            </Button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-[18px]">
            {error ? <ErrorNotice message={error} /> : null}
            <Field className="gap-1.5">
              <FieldLabel htmlFor="oms-connection-name">Name</FieldLabel>
              <Input
                id="oms-connection-name"
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                placeholder="OMS Staging"
                required
                value={name}
              />
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="oms-database-url">Database URL</FieldLabel>
              <div className="flex gap-1.5">
                <div className="relative flex-1">
                  <Lock className="text-muted-foreground pointer-events-none absolute top-[10px] left-2.5 size-3.5" />
                  <Input
                    autoComplete="off"
                    className="pl-[30px] font-mono text-sm"
                    id="oms-database-url"
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="postgresql://user:password@host:5432/database"
                    required
                    spellCheck={false}
                    type={visible ? "text" : "password"}
                    value={url}
                  />
                </div>
                <Button
                  aria-label={visible ? "Hide URL" : "Show URL"}
                  aria-pressed={visible}
                  onClick={() => setVisible(!visible)}
                  size="icon"
                  type="button"
                  variant="outline"
                >
                  <Eye />
                </Button>
              </div>
              <p className="text-muted-foreground text-xs">
                Stored encrypted. The saved password is never shown again. Only
                sslmode is used from URL options.
              </p>
            </Field>
            <ChoiceSelect
              choices={[
                { label: "Staging", value: "staging" },
                { label: "Production", value: "production" },
                { label: "Other", value: "custom" },
              ]}
              id="oms-connection-environment"
              label="Environment"
              onValueChange={(value) => {
                setEnvironment(value as SafetyClass);
                setEnteredOrigin(null);
                setApiToken("");
                onDirty();
              }}
              placeholder="Choose environment"
              value={environment}
            />
            <details
              className="rounded-card shadow-card p-4"
              onToggle={(event) => setApiOpen(event.currentTarget.open)}
            >
              <summary className="cursor-pointer text-sm font-medium">
                Optional OMS API connection
              </summary>
              <div className="mt-4 flex flex-col gap-4">
                <Field className="gap-1.5">
                  <FieldLabel htmlFor="oms-api-url">API URL</FieldLabel>
                  <Input
                    id="oms-api-url"
                    onChange={(e) => {
                      setEnteredOrigin(e.target.value);
                      setApiToken("");
                    }}
                    placeholder="https://staging-oms.example.com"
                    type="url"
                    value={apiOrigin}
                  />
                </Field>
                <Field className="gap-1.5">
                  <FieldLabel htmlFor="oms-api-token">Service token</FieldLabel>
                  <Input
                    autoComplete="new-password"
                    id="oms-api-token"
                    minLength={32}
                    onChange={(e) => {
                      setEnteredOrigin(apiOrigin);
                      setApiToken(e.target.value);
                    }}
                    type="password"
                    value={apiToken}
                  />
                </Field>
                <p className="text-muted-foreground text-xs">
                  For running cronjobs and Fraud review. We automatically check
                  that this API uses the selected database.
                </p>
              </div>
            </details>
            <p className="text-muted-foreground text-xs">
              Manage logs and site settings across this database. No OMS login
              or account ID is needed. The API connection is optional and can be
              added later.
            </p>
          </div>
          <div className="border-border flex justify-end gap-2 border-t px-5 py-3.5">
            <Button
              disabled={busy}
              onClick={() => setOpen(false)}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
            <Button disabled={busy} type="submit">
              {busy ? <LoaderCircle className="animate-spin" /> : null}
              {busy ? "Testing connection…" : "Test & save"}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
