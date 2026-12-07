import type { apiClient } from "@repo/api/client";

export type DatabaseConnection = Awaited<
  ReturnType<typeof apiClient.databaseConnections.list>
>["data"][number];

export type DatabaseBackup = Awaited<
  ReturnType<typeof apiClient.databaseBackups.list>
>["data"][number];

export type BackupStatus = DatabaseBackup["status"];

/** The connection's SSL mode as shown next to its port. */
export const sslLabel = (sslMode: string | null) => sslMode ?? "default";

export const ENGINE_LABELS: Record<DatabaseConnection["engine"], string> = {
  POSTGRESQL: "PostgreSQL",
};

/** Whether a backup can still change, and so is worth refreshing. */
export const isBackupActive = (status: BackupStatus) =>
  status === "QUEUED" || status === "RUNNING";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/** True when a URL points at the machine the toolkit's API runs on. */
export const isLocalHostUrl = (url: string): boolean => {
  try {
    return LOCAL_HOSTS.has(new URL(url.trim()).hostname);
  } catch {
    return false;
  }
};

const LEADING_SLASH = /^\//;
const SUPPORTED_SCHEMES = new Set(["postgresql:", "postgres:"]);
const URL_SCHEME = /^([a-z][a-z0-9+.-]*:)\/\//i;

/** The scheme of a URL the toolkit cannot use yet, for an early hint. */
export const unsupportedScheme = (url: string): string | null => {
  const match = URL_SCHEME.exec(url.trim());
  const scheme = match?.[1]?.toLowerCase();
  return scheme && !SUPPORTED_SCHEMES.has(scheme) ? scheme.slice(0, -1) : null;
};

export const backupDownloadPath = (backupId: string) =>
  `/api/databases/backups/${encodeURIComponent(backupId)}/download`;

export interface Reach {
  /** CSS colour of the dot. */
  dot: string;
  label: string;
  state: "down" | "unknown" | "up";
}

/** Whether the last check reached the database, as a dot and a label. */
export const reachOf = (
  connection: Pick<
    DatabaseConnection,
    "lastCheckError" | "lastCheckLatencyMs" | "lastCheckedAt"
  >
): Reach => {
  if (!connection.lastCheckedAt) {
    return {
      dot: "var(--wz-fg-6)",
      label: "Not checked yet",
      state: "unknown",
    };
  }
  if (connection.lastCheckError) {
    return { dot: "var(--wz-red)", label: "Unreachable", state: "down" };
  }
  return {
    dot: "var(--wz-green)",
    label:
      connection.lastCheckLatencyMs === null
        ? "Reachable"
        : `Reachable · ${connection.lastCheckLatencyMs} ms`,
    state: "up",
  };
};

/** What to try next after a failed connection test, read from its error. */
export const failureHint = (message: string): string => {
  const text = message.toLowerCase();
  if (text.includes("password authentication") || text.includes("role")) {
    return "Check the user name and password.";
  }
  if (text.includes("enotfound") || text.includes("getaddrinfo")) {
    return "Check the host name. It didn't resolve from here.";
  }
  if (text.includes("ssl")) {
    return "Turn off Require SSL if this database doesn't use SSL, or check its certificate.";
  }
  if (text.includes("does not exist")) {
    return "Check the database name at the end of the URL.";
  }
  if (
    text.includes("econnrefused") ||
    text.includes("timeout") ||
    text.includes("timed out")
  ) {
    return "Check the host and port, and that the database accepts connections from here.";
  }
  return "Check the URL and try again.";
};

/** A shell command that restores each backup file into $DATABASE_URL. */
export const restoreCommand = (fileNames: readonly string[]): string =>
  fileNames
    .map(
      (fileName) =>
        `pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" "${fileName}"`
    )
    .join("\n");

/** Why a connection URL can't be used, or null when it looks usable. */
export const urlProblem = (url: string): string | null => {
  const scheme = unsupportedScheme(url);
  if (scheme) {
    return `${scheme} databases aren't supported yet. Use a postgres:// URL.`;
  }
  try {
    const parsed = new URL(url.trim());
    const path = parsed.pathname.replace(LEADING_SLASH, "");
    if (
      SUPPORTED_SCHEMES.has(parsed.protocol) &&
      parsed.hostname &&
      parsed.username &&
      path
    ) {
      return null;
    }
  } catch {
    // Falls through to the format hint.
  }
  return "Use the format postgres://user:password@host:5432/database.";
};

const SSL_REQUIRED_MODES = new Set(["require", "verify-ca", "verify-full"]);

/**
 * The "Require SSL" choice a pasted URL implies: its own sslmode when it has
 * one, off for a database on this machine, otherwise no opinion.
 */
export const sslFromUrl = (url: string): boolean | null => {
  try {
    const parsed = new URL(url.trim());
    const mode = parsed.searchParams.get("sslmode");
    if (mode) {
      return SSL_REQUIRED_MODES.has(mode);
    }
  } catch {
    return null;
  }
  return isLocalHostUrl(url) ? false : null;
};

/** The host a URL points at, for "Connecting to host…". */
export const hostOf = (url: string): string => {
  try {
    return new URL(url.trim()).hostname || "the database";
  } catch {
    return "the database";
  }
};
