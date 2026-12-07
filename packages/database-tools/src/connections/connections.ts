import { type Prisma, prisma } from "@repo/database";
import { decryptSecret, encryptSecret } from "@repo/security/crypto";
import { recordDatabaseAudit } from "../audit";
import { adapterForEngine, resolveAdapter } from "../engines";
import type { DatabaseEngineAdapter, DatabaseTarget } from "../engines/types";
import { DatabaseToolsError } from "../errors";
import { redactSecrets, secretsOf } from "../redact";

export type DatabaseConnectionRecord =
  Prisma.DatabaseConnectionGetPayload<object>;

export interface ConnectionScope {
  connectionId: string;
  organizationId: string;
}

const MAX_ERROR_LENGTH = 2000;
const ACTIVE_BACKUP_STATUSES = ["QUEUED", "RUNNING"] as const;

const notFound = () =>
  new DatabaseToolsError(
    "CONNECTION_NOT_FOUND",
    "Database connection not found."
  );

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === "P2002";

const normalizeName = (name: string) => {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new DatabaseToolsError("INVALID_NAME", "Give the connection a name.");
  }
  return trimmed;
};

/** Connects once and reports the server version and how long it took. */
const timedCheck = async (
  adapter: DatabaseEngineAdapter,
  target: DatabaseTarget
) => {
  const started = performance.now();
  const server = await adapter.check(target);
  return { latencyMs: Math.round(performance.now() - started), server };
};

/** Applies the "Require SSL" choice to a URL, when one was made. */
const applySsl = (url: string, requireSsl: boolean | undefined) => {
  const trimmed = url.trim();
  if (requireSsl === undefined) {
    return trimmed;
  }
  return resolveAdapter(trimmed).withSsl(trimmed, requireSsl);
};

/** Parses and checks a URL; the URL itself is never kept outside `encrypted`. */
const inspectUrl = async (url: string) => {
  const adapter = resolveAdapter(url);
  const target = adapter.parseUrl(url);
  const { latencyMs, server } = await timedCheck(adapter, target);
  return {
    adapter,
    columns: {
      databaseName: target.databaseName,
      engine: adapter.engine,
      host: target.host,
      lastCheckError: null,
      lastCheckedAt: new Date(),
      lastCheckLatencyMs: latencyMs,
      port: target.port,
      serverVersion: server.text,
      sslMode: target.sslMode ?? null,
      urlEncrypted: encryptSecret(url.trim()),
      username: target.username,
    },
  };
};

export interface ConnectionTestResult {
  databaseName: string;
  engine: DatabaseConnectionRecord["engine"];
  host: string;
  latencyMs: number;
  port: number;
  serverVersion: string;
  sslMode: string | null;
}

/**
 * Connects to a URL without saving anything, so a form can show whether it
 * works before the connection is added.
 */
export const testConnectionUrl = async (input: {
  requireSsl?: boolean | undefined;
  url: string;
}): Promise<ConnectionTestResult> => {
  const url = applySsl(input.url, input.requireSsl);
  const { columns } = await inspectUrl(url);
  return {
    databaseName: columns.databaseName,
    engine: columns.engine,
    host: columns.host,
    latencyMs: columns.lastCheckLatencyMs,
    port: columns.port,
    serverVersion: columns.serverVersion,
    sslMode: columns.sslMode,
  };
};

export type ConnectionEnvironment = "PROD" | "STAGING" | "DEV";

const auditMetadata = (connection: DatabaseConnectionRecord) => ({
  databaseName: connection.databaseName,
  engine: connection.engine,
  environment: connection.environment,
  host: connection.host,
  name: connection.name,
});

export const listConnections = (
  organizationId: string
): Promise<DatabaseConnectionRecord[]> =>
  prisma.databaseConnection.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    where: { organizationId },
  });

/** Unscoped lookup, for deciding which organization a connection belongs to. */
export const findConnectionById = (
  connectionId: string
): Promise<DatabaseConnectionRecord | null> =>
  prisma.databaseConnection.findUnique({ where: { id: connectionId } });

export const getConnection = async ({
  connectionId,
  organizationId,
}: ConnectionScope): Promise<DatabaseConnectionRecord> => {
  const connection = await prisma.databaseConnection.findFirst({
    where: { id: connectionId, organizationId },
  });
  if (!connection) {
    throw notFound();
  }
  return connection;
};

/** Decrypts a connection for a tool to use. Callers must not persist it. */
export const openConnection = (
  connection: DatabaseConnectionRecord
): {
  adapter: DatabaseEngineAdapter;
  secrets: string[];
  target: DatabaseTarget;
} => {
  const adapter = adapterForEngine(connection.engine);
  const url = decryptSecret(connection.urlEncrypted);
  const target = adapter.parseUrl(url);
  return { adapter, secrets: secretsOf(url, target.password), target };
};

/** Saves a connection after proving it can be reached. */
export const createConnection = async (input: {
  actorId: string;
  environment?: ConnectionEnvironment | undefined;
  name: string;
  organizationId: string;
  requireSsl?: boolean | undefined;
  url: string;
}): Promise<DatabaseConnectionRecord> => {
  const name = normalizeName(input.name);
  const { columns } = await inspectUrl(applySsl(input.url, input.requireSsl));
  try {
    return await prisma.$transaction(async (db) => {
      const connection = await db.databaseConnection.create({
        data: {
          ...columns,
          createdById: input.actorId,
          ...(input.environment ? { environment: input.environment } : {}),
          name,
          organizationId: input.organizationId,
        },
      });
      await recordDatabaseAudit(db, {
        action: "database.connection.created",
        actorId: input.actorId,
        metadata: auditMetadata(connection),
        organizationId: connection.organizationId,
        targetId: connection.id,
        targetType: "DatabaseConnection",
      });
      return connection;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new DatabaseToolsError(
        "NAME_TAKEN",
        `A connection named "${name}" already exists.`
      );
    }
    throw error;
  }
};

/**
 * The URL an update should save, or undefined to keep the stored one. A
 * "Require SSL" change alone rewrites the stored URL.
 */
const nextUrl = (
  existing: DatabaseConnectionRecord,
  url: string | undefined,
  requireSsl: boolean | undefined
) => {
  if (url) {
    return applySsl(url, requireSsl);
  }
  if (requireSsl === undefined) {
    return;
  }
  const adapter = adapterForEngine(existing.engine);
  if (adapter.requiresSsl(existing.sslMode) === requireSsl) {
    return;
  }
  return adapter.withSsl(decryptSecret(existing.urlEncrypted), requireSsl);
};

/**
 * Renames a connection, replaces its URL or SSL choice, or several at once. A
 * changed URL is checked first.
 */
export const updateConnection = async (input: {
  actorId: string;
  environment?: ConnectionEnvironment | undefined;
  name?: string | undefined;
  requireSsl?: boolean | undefined;
  scope: ConnectionScope;
  url?: string | undefined;
}): Promise<DatabaseConnectionRecord> => {
  const existing = await getConnection(input.scope);
  const name =
    input.name === undefined ? existing.name : normalizeName(input.name);
  const url = nextUrl(existing, input.url, input.requireSsl);
  const columns = url ? (await inspectUrl(url)).columns : {};
  try {
    return await prisma.$transaction(async (db) => {
      const connection = await db.databaseConnection.update({
        data: {
          ...columns,
          ...(input.environment ? { environment: input.environment } : {}),
          name,
        },
        where: { id: existing.id },
      });
      await recordDatabaseAudit(db, {
        action: "database.connection.updated",
        actorId: input.actorId,
        metadata: {
          ...auditMetadata(connection),
          environmentChanged: connection.environment !== existing.environment,
          renamed: name !== existing.name,
          sslChanged: Boolean(url) && connection.sslMode !== existing.sslMode,
          urlReplaced: Boolean(input.url),
        },
        organizationId: connection.organizationId,
        targetId: connection.id,
        targetType: "DatabaseConnection",
      });
      return connection;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new DatabaseToolsError(
        "NAME_TAKEN",
        `A connection named "${name}" already exists.`
      );
    }
    throw error;
  }
};

/**
 * Connects to the database and records the outcome on the connection. An
 * unreachable database is a result, not an error.
 */
export const checkConnection = async (
  scope: ConnectionScope
): Promise<DatabaseConnectionRecord> => {
  const connection = await getConnection(scope);
  const { adapter, secrets, target } = openConnection(connection);
  try {
    const { latencyMs, server } = await timedCheck(adapter, target);
    return await prisma.databaseConnection.update({
      data: {
        lastCheckError: null,
        lastCheckedAt: new Date(),
        lastCheckLatencyMs: latencyMs,
        serverVersion: server.text,
      },
      where: { id: connection.id },
    });
  } catch (error) {
    const message = redactSecrets(
      error instanceof Error ? error.message : "The check failed.",
      secrets
    ).slice(0, MAX_ERROR_LENGTH);
    return prisma.databaseConnection.update({
      data: {
        lastCheckError: message,
        lastCheckedAt: new Date(),
        lastCheckLatencyMs: null,
      },
      where: { id: connection.id },
    });
  }
};

/** Deletes a connection. Its finished backups, and their files, are kept. */
export const deleteConnection = async (input: {
  actorId: string;
  scope: ConnectionScope;
}): Promise<void> => {
  await prisma.$transaction(async (db) => {
    const connection = await db.databaseConnection.findFirst({
      where: {
        id: input.scope.connectionId,
        organizationId: input.scope.organizationId,
      },
    });
    if (!connection) {
      throw notFound();
    }
    const active = await db.databaseBackup.count({
      where: {
        connectionId: connection.id,
        status: { in: [...ACTIVE_BACKUP_STATUSES] },
      },
    });
    if (active > 0) {
      throw new DatabaseToolsError(
        "CONNECTION_BUSY",
        "A backup of this connection is still running. Wait for it to finish, then delete the connection."
      );
    }
    await db.databaseConnection.delete({ where: { id: connection.id } });
    await recordDatabaseAudit(db, {
      action: "database.connection.deleted",
      actorId: input.actorId,
      metadata: auditMetadata(connection),
      organizationId: connection.organizationId,
      targetId: connection.id,
      targetType: "DatabaseConnection",
    });
  });
};
