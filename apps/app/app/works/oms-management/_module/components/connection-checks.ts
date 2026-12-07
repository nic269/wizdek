"use client";
import { useRef, useState } from "react";
import type { SafetyClass } from "../lib/contracts";
import { request } from "./management-app";

export const DATABASE_URL = /^postgres(ql)?:\/\/.+/i;
export const MIN_TOKEN = 32;

/** What the server found when it tried the form's values; nothing is saved. */
interface TestResult {
  api: { message?: string; ok: boolean } | null;
  database:
    | { host: string; name: string; ok: true }
    | { message: string; ok: false };
}

export type Check =
  | { state: "idle" }
  | { key: string; state: "checking" }
  | { key: string; message: string; state: "ok" }
  | { key: string; message: string; state: "fail" };

export const IDLE: Check = { state: "idle" };

/** The saved connection being edited; absent while adding one. */
export interface EditTarget {
  apiOrigin: string;
  profileId: string;
  revision: number;
}

const keyOf = (check: Check) => ("key" in check ? check.key : "");

export const errorText = (cause: unknown, fallback: string) =>
  cause instanceof Error ? cause.message : fallback;

export const sameOrigin = (a: string, b: string) => {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
};

/** Turns a test result into the database line and the API line. */
const checksOf = (
  result: TestResult,
  keys: { api: string; database: string }
): { api: Check; database: Check } => {
  const db = result.database;
  if (!db.ok) {
    return {
      api: {
        key: keys.api,
        message: "Fix the database first; the API is checked against it.",
        state: "fail",
      },
      database: { key: keys.database, message: db.message, state: "fail" },
    };
  }
  return {
    api: result.api?.ok
      ? { key: keys.api, message: "Reachable, uses this database", state: "ok" }
      : {
          key: keys.api,
          message: result.api?.message ?? "The OMS API could not be checked.",
          state: "fail",
        },
    database: {
      key: keys.database,
      message: `Connected to ${db.name}`,
      state: "ok",
    },
  };
};

/** The request body that tries the form without saving it. */
const testBody = ({
  editing,
  environment,
  includeApi,
  origin,
  token,
  url,
}: {
  editing: EditTarget | null;
  environment: SafetyClass | "";
  includeApi: boolean;
  origin: string;
  token: string;
  url: string;
}) => {
  if (editing) {
    return {
      action: "test-edit",
      data: {
        api: includeApi ? { origin, ...(token ? { token } : {}) } : null,
        environment: environment || "custom",
        name: "",
        profileId: editing.profileId,
        revision: editing.revision,
        ...(url ? { url } : {}),
      },
    };
  }
  return {
    action: "test-url",
    data: {
      environment: environment || "custom",
      url,
      ...(includeApi ? { api: { origin, token } } : {}),
    },
  };
};

interface BlurLike {
  relatedTarget: EventTarget | null;
}

/**
 * Leaving a field for a Check button: that button decides what is checked,
 * so the field doesn't also check its own part.
 */
const toCheckButton = (event?: BlurLike) =>
  event?.relatedTarget instanceof HTMLElement &&
  event.relatedTarget.dataset.connectionCheck !== undefined;

/**
 * Tries the form's database, and its OMS API, without saving. The API is
 * checked against the database, so an API check also reports the database.
 * Only the latest attempt is shown, and only while the values are unchanged.
 */
export function useConnectionChecks({
  editing,
  environment,
  origin,
  token,
  url,
}: {
  editing: EditTarget | null;
  environment: SafetyClass | "";
  origin: string;
  token: string;
  url: string;
}) {
  const [database, setDatabase] = useState<Check>(IDLE);
  const [api, setApi] = useState<Check>(IDLE);
  // Each part keeps only its own latest attempt.
  const latest = useRef({ api: 0, database: 0 });
  // While editing, a blank URL keeps (and checks) the saved database.
  const databaseReady = DATABASE_URL.test(url) || (editing !== null && !url);
  // While editing, a blank token keeps the saved one for the same API URL.
  const keepsToken =
    editing !== null && !token && sameOrigin(origin, editing.apiOrigin);
  const apiReady = Boolean(origin) && (token.length >= MIN_TOKEN || keepsToken);
  const keys = {
    api: `api\n${url}\n${origin}\n${token}`,
    database: `db\n${url}`,
  };
  /**
   * Checks one part and shows the result on that part only. The API is
   * checked against the database, so the server tries the database too,
   * but an API check never changes the database's status.
   */
  const attempt = async (part: "api" | "database") => {
    const includeApi = part === "api";
    const set = includeApi ? setApi : setDatabase;
    const key = keys[part];
    latest.current[part] += 1;
    const id = latest.current[part];
    set({ key, state: "checking" });
    try {
      const result = await request<TestResult>("profiles", {
        body: JSON.stringify(
          testBody({ editing, environment, includeApi, origin, token, url })
        ),
        method: "POST",
      });
      if (id === latest.current[part]) {
        set(checksOf(result, keys)[part]);
      }
    } catch (cause) {
      if (id === latest.current[part]) {
        set({
          key,
          message: errorText(cause, "The connection could not be checked."),
          state: "fail",
        });
      }
    }
  };
  const run = (part: "api" | "database") => {
    attempt(part).catch(() => undefined);
  };
  /** Not checking, and not yet checked with these values. */
  const due = (check: Check, key: string) =>
    check.state !== "checking" && keyOf(check) !== key;
  const shown = (check: Check, key: string) =>
    keyOf(check) === key ? check : IDLE;
  const checking = database.state === "checking" || api.state === "checking";
  return {
    api: shown(api, keys.api),
    apiReady,
    checkApi: () => {
      if (databaseReady && apiReady) {
        run("api");
      }
    },
    checkDatabase: () => {
      if (databaseReady) {
        run("database");
      }
    },
    checking,
    database: shown(database, keys.database),
    databaseReady,
    keepsToken,
    /** Checks a part once its values are complete and new. */
    onApiBlur: (event?: BlurLike) => {
      if (
        !toCheckButton(event) &&
        databaseReady &&
        apiReady &&
        due(api, keys.api)
      ) {
        run("api");
      }
    },
    onDatabaseBlur: (event?: BlurLike) => {
      if (
        !toCheckButton(event) &&
        url &&
        databaseReady &&
        due(database, keys.database)
      ) {
        run("database");
      }
    },
  };
}
