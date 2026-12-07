"use client";
import {
  Button,
  CircleCheck,
  CircleX,
  choiceCard,
  cn,
  Eye,
  EyeOff,
  InlineDelete,
  Input,
  LoaderCircle,
  notifyAction,
  TriangleAlert,
  toast,
} from "@repo/design-system";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@repo/design-system/components/ui/input-group";
import {
  RadioGroup,
  RadioGroupItem,
} from "@repo/design-system/components/ui/radio-group";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { useQuery } from "@tanstack/react-query";
import {
  type FocusEvent,
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from "react";
import type { PublicProfile, SafetyClass } from "../lib/contracts";
import {
  type Check,
  DATABASE_URL,
  type EditTarget,
  errorText,
  MIN_TOKEN,
  useConnectionChecks,
} from "./connection-checks";
import { request } from "./management-app";
import { ErrorNotice } from "./oms-ui";

const ENVIRONMENTS: { dot: string; label: string; value: SafetyClass }[] = [
  { dot: "var(--wz-red)", label: "Production", value: "production" },
  { dot: "var(--wz-cyan)", label: "Staging", value: "staging" },
  { dot: "var(--wz-fg-6)", label: "Other", value: "custom" },
];

/** The saved settings an edit starts from; secrets are never returned. */
interface ConnectionDetails {
  api: { origin: string } | null;
  database: { host: string; name: string; port: number; user: string };
  presetChanged: boolean;
}

const EnvironmentCards = ({
  invalid,
  labelId,
  onChange,
  value,
}: {
  invalid: boolean;
  labelId: string;
  onChange: (value: SafetyClass) => void;
  value: SafetyClass | "";
}) => (
  <RadioGroup
    aria-invalid={invalid}
    aria-labelledby={labelId}
    className="flex gap-2"
    onValueChange={(next) => onChange(next as SafetyClass)}
    value={value}
  >
    {ENVIRONMENTS.map((choice) => (
      // biome-ignore lint/a11y/noLabelWithoutControl: the RadioGroupItem inside is the control; the whole card selects it.
      <label
        className={cn(
          choiceCard(value === choice.value),
          "text-wz-fg relative flex h-[38px] min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[8px] px-3 text-[13px]",
          invalid && "border-[color-mix(in_srgb,var(--wz-red)_45%,transparent)]"
        )}
        key={choice.value}
      >
        <RadioGroupItem
          aria-label={choice.label}
          className="sr-only"
          value={choice.value}
        />
        <span
          aria-hidden="true"
          className="size-[7px] flex-none rounded-full"
          style={{ background: choice.dot }}
        />
        {choice.label}
      </label>
    ))}
  </RadioGroup>
);

const Hint = ({
  children,
  id,
  invalid = false,
}: {
  children: ReactNode;
  id?: string;
  invalid?: boolean;
}) => (
  <span
    className={cn("text-[12px]", invalid ? "text-wz-red-3" : "text-wz-fg-4")}
    id={id}
  >
    {children}
  </span>
);

/** A part's latest check, shown beside its title. */
const CheckStatus = ({ check, id }: { check: Check; id: string }) => {
  if (check.state === "idle") {
    return null;
  }
  if (check.state === "checking") {
    return (
      <span
        className="text-wz-fg-3 wz-up flex items-center gap-1.5 text-[12px] font-normal"
        id={id}
        role="status"
      >
        <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
        Checking…
      </span>
    );
  }
  const ok = check.state === "ok";
  return (
    <span
      className={cn(
        "wz-up flex min-w-0 items-start gap-1.5 text-[12px] font-normal",
        ok ? "text-wz-green-3" : "text-wz-red-3"
      )}
      id={id}
      role={ok ? "status" : "alert"}
    >
      {ok ? (
        <CircleCheck aria-hidden="true" className="mt-px size-3.5 flex-none" />
      ) : (
        <CircleX aria-hidden="true" className="mt-px size-3.5 flex-none" />
      )}
      <span className="min-w-0 break-words">{check.message}</span>
    </span>
  );
};

/** A masked input for a value that carries a secret. */
const SecretInput = ({
  describedBy,
  id,
  invalid,
  label,
  onBlur,
  onChange,
  placeholder,
  value,
}: {
  describedBy: string;
  id: string;
  invalid: boolean;
  label: string;
  onBlur: (event: FocusEvent<HTMLInputElement>) => void;
  onChange: (value: string) => void;
  placeholder: string;
  value: string;
}) => {
  const [shown, setShown] = useState(false);
  return (
    <InputGroup className="h-9">
      <InputGroupInput
        aria-describedby={describedBy}
        aria-invalid={invalid}
        autoComplete="off"
        className="font-mono text-[12.5px]"
        id={id}
        onBlur={onBlur}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        type={shown ? "text" : "password"}
        value={value}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          aria-label={shown ? `Hide ${label}` : `Show ${label}`}
          aria-pressed={shown}
          className="wz-tip"
          onClick={() => setShown(!shown)}
          size="icon-xs"
        >
          {shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
};

/**
 * One part of the connection in a bordered box: its title with the latest
 * check beside it, and a button that checks just this part.
 */
const Part = ({
  canCheck,
  check,
  checkLabel,
  children,
  description,
  id,
  onCheck,
  optional = false,
  title,
}: {
  canCheck: boolean;
  check: Check;
  checkLabel: string;
  children: ReactNode;
  description: string;
  id: string;
  onCheck: () => void;
  optional?: boolean;
  title: string;
}) => (
  <section
    aria-labelledby={id}
    className="border-wz-border flex flex-col gap-4 rounded-[10px] border p-4"
  >
    <div className="flex items-start gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h3
            className="m-0 flex items-center gap-2 text-[13px] font-medium"
            id={id}
          >
            {title}
            {optional ? (
              <span className="text-wz-fg-4 bg-wz-subtle rounded-full px-1.5 text-[11px] font-normal">
                Optional
              </span>
            ) : null}
          </h3>
          <CheckStatus check={check} id={`${id}-check`} />
        </div>
        <p className="text-wz-fg-4 m-0 text-[12px]">{description}</p>
      </div>
      <Button
        aria-label={checkLabel}
        className="h-7 flex-none px-2.5 text-[12px]"
        data-connection-check=""
        disabled={!canCheck || check.state === "checking"}
        onClick={onCheck}
        type="button"
        variant="outline"
      >
        Check
      </Button>
    </div>
    {children}
  </section>
);

const ProductionWarning = () => (
  <div className="text-wz-amber-2 flex gap-2 rounded-[10px] border border-[color-mix(in_srgb,var(--wz-amber)_25%,transparent)] bg-[color-mix(in_srgb,var(--wz-amber)_8%,transparent)] px-3 py-2.5 text-[13px]">
    <TriangleAlert aria-hidden="true" className="mt-px size-4 flex-none" />
    <span>
      Production: settings changes and commands affect live orders. Use a
      read-only database user unless you need to change site settings.
    </span>
  </div>
);

/** The reasons, if any, the URL and API fields can't be saved as they are. */
const problemsOf = ({
  apiTouched,
  editing,
  keepsToken,
  origin,
  token,
  tried,
  url,
}: {
  apiTouched: boolean;
  editing: EditTarget | null;
  keepsToken: boolean;
  origin: string;
  token: string;
  tried: boolean;
  url: string;
}) => {
  let urlProblem = "";
  if (url && !DATABASE_URL.test(url)) {
    urlProblem =
      "Enter a PostgreSQL URL: postgresql://user:password@host:5432/database.";
  } else if (tried && !url && !editing) {
    urlProblem = "Paste the database URL.";
  }
  let apiProblem = "";
  if (tried && token && !origin) {
    apiProblem = "Enter the API URL for this service token.";
  } else if (tried && origin && !token && !keepsToken) {
    apiProblem = editing?.apiOrigin
      ? "Enter a new service token when changing the API URL."
      : "Enter the service token for this API URL.";
  } else if ((tried || apiTouched) && token && token.length < MIN_TOKEN) {
    apiProblem = `The service token is at least ${MIN_TOKEN} characters.`;
  }
  return { apiProblem, urlProblem };
};

const ApiFields = ({
  canCheck,
  check,
  editing,
  ids,
  knownOrigin,
  onCheck,
  onDirty,
  onOrigin,
  onOriginBlur,
  onToken,
  onTokenBlur,
  origin,
  problem,
  token,
  waiting,
}: {
  canCheck: boolean;
  check: Check;
  editing: EditTarget | null;
  ids: string;
  knownOrigin: string;
  onCheck: () => void;
  onDirty: () => void;
  onOrigin: (value: string) => void;
  onOriginBlur: (event: FocusEvent<HTMLInputElement>) => void;
  onToken: (value: string) => void;
  onTokenBlur: (event: FocusEvent<HTMLInputElement>) => void;
  origin: string;
  problem: string;
  token: string;
  /** Both API fields are filled but the database URL isn't usable yet. */
  waiting: boolean;
}) => {
  let hint: ReactNode = null;
  if (problem) {
    hint = <Hint invalid>{problem}</Hint>;
  } else if (editing?.apiOrigin && !origin.trim()) {
    hint = <Hint>Saving without an API URL removes the API connection.</Hint>;
  } else if (waiting) {
    hint = <Hint>The API is checked once the database URL is valid.</Hint>;
  }
  return (
    <Part
      canCheck={canCheck}
      check={check}
      checkLabel="Check the OMS API"
      description="Needed only to run cron jobs immediately and for Fraud review. You can add it later."
      id={`${ids}-api`}
      onCheck={onCheck}
      optional
      title="OMS API"
    >
      <div className="flex flex-col gap-1.5">
        <label className="text-[13px] font-medium" htmlFor={`${ids}-api-url`}>
          API URL
        </label>
        <Input
          aria-describedby={`${ids}-api-check`}
          className="h-9 font-mono text-[12.5px]"
          id={`${ids}-api-url`}
          onBlur={onOriginBlur}
          onChange={(event) => onOrigin(event.target.value)}
          placeholder={knownOrigin || "https://oms-api.example.com"}
          spellCheck={false}
          type="url"
          value={origin}
        />
        {knownOrigin && !origin.trim() ? (
          <button
            className="text-wz-accent-2 hover:text-wz-accent-3 self-start border-0 bg-transparent p-0 text-[12px]"
            onClick={() => {
              onOrigin(knownOrigin);
              onDirty();
            }}
            type="button"
          >
            Use {knownOrigin}
          </button>
        ) : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <label className="text-[13px] font-medium" htmlFor={`${ids}-api-token`}>
          Service token
        </label>
        <SecretInput
          describedBy={`${ids}-api-check`}
          id={`${ids}-api-token`}
          invalid={Boolean(problem) || check.state === "fail"}
          label="token"
          onBlur={onTokenBlur}
          onChange={onToken}
          placeholder={
            editing?.apiOrigin
              ? "Leave blank to keep the current token"
              : "At least 32 characters"
          }
          value={token}
        />
        {hint}
      </div>
    </Part>
  );
};

/** Asks again before acting: the first click arms the button for 3 seconds. */
const ConfirmButton = ({
  children,
  confirmLabel,
  disabled,
  onConfirm,
}: {
  children: string;
  confirmLabel: string;
  disabled: boolean;
  onConfirm: () => void;
}) => {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) {
      return;
    }
    const timer = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(timer);
  }, [armed]);
  const label = armed ? confirmLabel : children;
  return (
    <Button
      className="h-8"
      disabled={disabled}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
        }
      }}
      type="button"
      variant="outline"
    >
      {label}
    </Button>
  );
};

const NameField = ({
  id,
  invalid,
  isNew,
  onChange,
  value,
}: {
  id: string;
  invalid: boolean;
  isNew: boolean;
  onChange: (value: string) => void;
  value: string;
}) => (
  <div className="flex flex-col gap-1.5">
    <label className="text-[13px] font-medium" htmlFor={id}>
      Name
    </label>
    <Input
      aria-describedby={`${id}-hint`}
      aria-invalid={invalid}
      autoFocus={isNew}
      className="h-9"
      id={id}
      maxLength={80}
      onChange={(event) => onChange(event.target.value)}
      placeholder="OMS Staging"
      value={value}
    />
    <Hint id={`${id}-hint`} invalid={invalid}>
      {invalid
        ? "Give the connection a name."
        : "Shown in the connection list and the sidebar."}
    </Hint>
  </div>
);

const DatabasePart = ({
  check,
  hint,
  ids,
  isNew,
  onBlur,
  onChange,
  onCheck,
  problem,
  ready,
  value,
}: {
  check: Check;
  hint: string;
  ids: string;
  isNew: boolean;
  onBlur: (event: FocusEvent<HTMLInputElement>) => void;
  onChange: (value: string) => void;
  onCheck: () => void;
  problem: string;
  ready: boolean;
  value: string;
}) => (
  <Part
    canCheck={ready}
    check={check}
    checkLabel="Check the database"
    description="The OMS database whose logs and site settings you manage."
    id={`${ids}-db`}
    onCheck={onCheck}
    title="Database"
  >
    <div className="flex flex-col gap-1.5">
      <label className="text-[13px] font-medium" htmlFor={`${ids}-url`}>
        Database URL
      </label>
      <SecretInput
        describedBy={`${ids}-url-hint ${ids}-db-check`}
        id={`${ids}-url`}
        invalid={Boolean(problem) || check.state === "fail"}
        label="URL"
        onBlur={onBlur}
        onChange={onChange}
        placeholder={
          isNew
            ? "postgresql://user:password@host:5432/database"
            : "Leave blank to keep the current database"
        }
        value={value}
      />
      <Hint id={`${ids}-url-hint`} invalid={Boolean(problem)}>
        {hint}
      </Hint>
    </div>
  </Part>
);

/** Disabling and the server preset, for a saved connection only. */
const ProfileActions = ({
  disabled,
  onDone,
  onError,
  presetChanged,
  profile,
}: {
  disabled: boolean;
  onDone: () => void;
  onError: (message: string) => void;
  presetChanged: boolean;
  profile: PublicProfile;
}) => {
  const [busy, setBusy] = useState(false);
  const changeState = async (action: "disable" | "reset") => {
    setBusy(true);
    try {
      await notifyAction(
        request("profiles", {
          body: JSON.stringify({
            action,
            data: { profileId: profile.id, revision: profile.revision },
          }),
          method: "POST",
        }),
        {
          error: () => "Could not update the connection",
          loading:
            action === "reset"
              ? "Restoring connection…"
              : "Disabling connection…",
          success:
            action === "reset" ? "Connection restored" : "Connection disabled",
        }
      );
      onDone();
    } catch (cause) {
      onError(errorText(cause, "Could not update the connection."));
      setBusy(false);
    }
  };
  const run = (action: "disable" | "reset") => {
    changeState(action).catch(() => undefined);
  };
  return (
    <div className="border-wz-line-2 mt-auto flex flex-col gap-4 border-t pt-4">
      {profile.preset ? (
        <div className="flex items-center gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[13px] font-medium">Server preset</span>
            <span className="text-wz-fg-4 text-[12px]">
              {presetChanged
                ? "The server preset has changed since this revision."
                : "Restores the connection the server provides, as a new revision."}
            </span>
          </div>
          <ConfirmButton
            confirmLabel={presetChanged ? "Apply?" : "Reset?"}
            disabled={disabled || busy}
            onConfirm={() => run("reset")}
          >
            {presetChanged ? "Apply update" : "Reset"}
          </ConfirmButton>
        </div>
      ) : null}
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[13px] font-medium">Disable connection</span>
          <span className="text-wz-fg-4 text-[12px]">
            Removes it from OMS management. Its history is kept.
          </span>
        </div>
        {busy ? (
          <LoaderCircle
            aria-label="Updating connection"
            className="text-wz-fg-3 size-4 animate-spin"
          />
        ) : (
          <InlineDelete
            className="wz-tip-end"
            confirmLabel="Disable?"
            disabled={disabled}
            label="Disable connection"
            onConfirm={() => run("disable")}
            tooltip="Disable"
          />
        )}
      </div>
    </div>
  );
};

/** The saved connection's details, loaded only while editing. */
function useDetails(profile: PublicProfile | null) {
  return useQuery({
    enabled: profile !== null,
    queryFn: ({ signal }) =>
      request<ConnectionDetails>(
        `profiles?${new URLSearchParams({
          id: profile?.id ?? "",
          revision: String(profile?.revision ?? 0),
        })}`,
        { signal }
      ),
    queryKey: ["oms-profile-editor", profile?.id, profile?.revision],
  });
}

/** The saved connection an edit starts from, or nothing while adding. */
function useEditTarget(profile: PublicProfile | null) {
  const details = useDetails(profile);
  // The saved revision's details are the source of truth once loaded.
  const savedOrigin = details.data
    ? (details.data.api?.origin ?? "")
    : (profile?.apiOrigin ?? "");
  const editing: EditTarget | null = profile
    ? {
        apiOrigin: savedOrigin,
        profileId: profile.id,
        revision: profile.revision,
      }
    : null;
  return { details, editing, savedOrigin };
}

/** An API URL other connections in this environment already use. */
const knownOriginOf = (
  profiles: PublicProfile[],
  environment: SafetyClass | ""
) => {
  const origins = new Set(
    profiles
      .filter(
        (profile) => profile.enabled && profile.safetyClass === environment
      )
      .flatMap((profile) => (profile.apiOrigin ? [profile.apiOrigin] : []))
  );
  return (origins.size === 1 ? [...origins][0] : "") ?? "";
};

/** Names the saved database a blank URL keeps. */
const urlHintOf = (current?: ConnectionDetails["database"]) =>
  current
    ? `Leave blank to keep ${current.user}@${current.host}:${current.port}/${current.name}.`
    : "Stored encrypted; the password is never shown again.";

/** Both API fields empty, or a usable API URL and token. */
const apiValidOf = (origin: string, token: string, apiReady: boolean) =>
  (!(origin || token) || (Boolean(origin) && apiReady)) &&
  (!token || token.length >= MIN_TOKEN);

/** The body that saves the form: a new connection, or a new revision. */
const saveBody = ({
  editing,
  environment,
  name,
  origin,
  token,
  url,
}: {
  editing: EditTarget | null;
  environment: SafetyClass;
  name: string;
  origin: string;
  token: string;
  url: string;
}) =>
  editing
    ? {
        action: "save-edit",
        data: {
          api: origin ? { origin, ...(token ? { token } : {}) } : null,
          environment,
          name,
          profileId: editing.profileId,
          revision: editing.revision,
          ...(url ? { url } : {}),
        },
      }
    : {
        action: "save-url",
        data: {
          environment,
          name,
          url,
          ...(origin ? { api: { origin, token } } : {}),
        },
      };

/**
 * Adds an OMS connection, or edits a saved one, in a drawer: a database URL
 * and, optionally, the OMS API that runs cron jobs and Fraud review. Each
 * part has its own check, and the server checks both again before saving.
 */
export function ConnectionEditor({
  profile,
  profiles,
  onClose,
  onSaved,
  onDirty,
}: {
  profile: PublicProfile | null;
  profiles: PublicProfile[];
  onClose: () => void;
  onSaved: (profileId?: string) => void;
  onDirty: () => void;
}) {
  const ids = useId();
  const { details, editing, savedOrigin } = useEditTarget(profile);
  const [open, setOpen] = useState(true);
  const [saved, setSaved] = useState<{ id?: string } | null>(null);
  const [name, setName] = useState(profile?.name ?? "");
  const [environment, setEnvironment] = useState<SafetyClass | "">(
    profile?.safetyClass ?? ""
  );
  const [url, setUrl] = useState("");
  // Follows the saved API URL until the user types their own.
  const [typedOrigin, setApiOrigin] = useState<string | null>(null);
  const apiOrigin = typedOrigin ?? savedOrigin;
  const [apiToken, setApiToken] = useState("");
  const [tried, setTried] = useState(false);
  const [apiTouched, setApiTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const knownOrigin = knownOriginOf(profiles, environment);
  const trimmedName = name.trim();
  const trimmedUrl = url.trim();
  const origin = apiOrigin.trim();
  const token = apiToken.trim();
  const checks = useConnectionChecks({
    editing,
    environment,
    origin,
    token,
    url: trimmedUrl,
  });
  const { apiProblem, urlProblem } = problemsOf({
    apiTouched,
    editing,
    keepsToken: checks.keepsToken,
    origin,
    token,
    tried,
    url: trimmedUrl,
  });
  const nameInvalid = tried && !trimmedName;
  const environmentInvalid = tried && !environment;

  const finish = (result: { id?: string }) => {
    setSaved(result);
    setOpen(false);
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    setError("");
    if (
      busy ||
      !(trimmedName && environment && checks.databaseReady) ||
      !apiValidOf(origin, token, checks.apiReady)
    ) {
      return;
    }
    setBusy(true);
    try {
      const result = await request<{ profile: PublicProfile }>("profiles", {
        body: JSON.stringify(
          saveBody({
            editing,
            environment,
            name: trimmedName,
            origin,
            token,
            url: trimmedUrl,
          })
        ),
        method: "POST",
      });
      setUrl("");
      setApiToken("");
      finish(editing ? {} : { id: result.profile.id });
    } catch (cause) {
      const message = errorText(cause, "Could not save the connection.");
      toast.error("Could not save the connection", { description: message });
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  const urlHint = urlProblem || urlHintOf(details.data?.database);

  return (
    <Sheet
      onOpenChange={(next) => {
        if (!(next || busy)) {
          setOpen(false);
        }
      }}
      onOpenChangeComplete={(shown) => {
        if (shown) {
          return;
        }
        if (saved) {
          onSaved(saved.id);
        } else {
          onClose();
        }
      }}
      open={open}
    >
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-[min(480px,calc(100%-16px))]"
        side="right"
      >
        <form
          className="flex min-h-0 flex-1 flex-col"
          noValidate
          onChange={onDirty}
          onSubmit={submit}
        >
          <SheetHeader>
            <SheetTitle>
              {profile ? "Edit connection" : "Add a connection"}
            </SheetTitle>
            <SheetDescription>
              {profile
                ? "Changes are checked and saved as a new revision. Secrets are never shown again."
                : "Manage logs and site settings for one OMS database. No OMS login or account ID is needed."}
            </SheetDescription>
          </SheetHeader>
          <SheetBody>
            {error ? <ErrorNotice message={error} /> : null}
            {details.error ? (
              <ErrorNotice message={details.error.message} />
            ) : null}
            <NameField
              id={`${ids}-name`}
              invalid={nameInvalid}
              isNew={!profile}
              onChange={setName}
              value={name}
            />
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium" id={`${ids}-env`}>
                Environment
              </span>
              <EnvironmentCards
                invalid={environmentInvalid}
                labelId={`${ids}-env`}
                onChange={(next) => {
                  setEnvironment(next);
                  onDirty();
                }}
                value={environment}
              />
              {environmentInvalid ? (
                <Hint invalid>Choose where this database runs.</Hint>
              ) : null}
            </div>
            {environment === "production" ? <ProductionWarning /> : null}
            <DatabasePart
              check={checks.database}
              hint={urlHint}
              ids={ids}
              isNew={!profile}
              onBlur={checks.onDatabaseBlur}
              onChange={setUrl}
              onCheck={() => {
                setTried(true);
                checks.checkDatabase();
              }}
              problem={urlProblem}
              ready={checks.databaseReady}
              value={url}
            />
            <ApiFields
              canCheck={checks.databaseReady && checks.apiReady}
              check={checks.api}
              editing={editing}
              ids={ids}
              knownOrigin={knownOrigin}
              onCheck={() => {
                setTried(true);
                checks.checkApi();
              }}
              onDirty={onDirty}
              onOrigin={setApiOrigin}
              onOriginBlur={checks.onApiBlur}
              onToken={setApiToken}
              onTokenBlur={(event) => {
                setApiTouched(true);
                checks.onApiBlur(event);
              }}
              origin={apiOrigin}
              problem={apiProblem}
              token={apiToken}
              waiting={checks.apiReady && !checks.databaseReady}
            />
            {profile ? (
              <ProfileActions
                disabled={busy}
                onDone={() => finish({})}
                onError={setError}
                presetChanged={details.data?.presetChanged ?? false}
                profile={profile}
              />
            ) : null}
          </SheetBody>
          <SheetFooter>
            <Button
              className="h-8"
              disabled={busy}
              onClick={() => setOpen(false)}
              type="button"
              variant="ghost"
            >
              Cancel
            </Button>
            <Button
              aria-busy={busy}
              className="h-8 min-w-[130px]"
              disabled={busy}
              type="submit"
            >
              {busy ? (
                <LoaderCircle aria-hidden="true" className="animate-spin" />
              ) : null}
              {busy ? "Saving…" : saveLabelOf(profile)}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

const saveLabelOf = (profile: PublicProfile | null) =>
  profile ? "Save changes" : "Save connection";
