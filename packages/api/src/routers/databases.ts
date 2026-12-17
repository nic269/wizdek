import {
  adapterForEngine,
  checkConnection,
  createConnection,
  type DatabaseBackupRecord,
  type DatabaseConnectionRecord,
  deleteBackup,
  deleteConnection,
  listBackups,
  listConnections,
  listDatabaseTables,
  requesterNamesOf,
  runDatabaseQuery,
  startBackup,
  testConnectionUrl,
  updateConnection,
} from "@repo/database-tools";
import { removeGrantsOf } from "@repo/functions";
import { getStorageProvider } from "@repo/storage";
import { tableSchema } from "../contracts/databases";
import { ApiError } from "../errors";
import { getJobProvider } from "../jobs";
import {
  requireBackupPermission,
  requireConnectionPermission,
  requireOrganizationAccess,
  requireOrganizationPermission,
} from "./authz";
import { withDatabaseErrors } from "./database-errors";
import { os } from "./implementer";

/** Every field but the encrypted URL. */
export const toPublicConnection = (connection: DatabaseConnectionRecord) => ({
  createdAt: connection.createdAt,
  databaseName: connection.databaseName,
  engine: connection.engine,
  environment: connection.environment,
  host: connection.host,
  id: connection.id,
  lastCheckError: connection.lastCheckError,
  lastCheckedAt: connection.lastCheckedAt,
  lastCheckLatencyMs: connection.lastCheckLatencyMs,
  name: connection.name,
  organizationId: connection.organizationId,
  port: connection.port,
  requiresSsl: adapterForEngine(connection.engine).requiresSsl(
    connection.sslMode
  ),
  serverVersion: connection.serverVersion,
  sslMode: connection.sslMode,
  updatedAt: connection.updatedAt,
  username: connection.username,
});

export const toPublicBackup = (
  backup: DatabaseBackupRecord,
  requesterNames: Map<string, string> = new Map()
) => ({
  checksumSha256: backup.checksumSha256,
  completedAt: backup.completedAt,
  connectionId: backup.connectionId,
  connectionName: backup.connectionName,
  createdAt: backup.createdAt,
  databaseName: backup.databaseName,
  engine: backup.engine,
  error: backup.error,
  fileName: backup.fileName,
  id: backup.id,
  organizationId: backup.organizationId,
  requestedByName: backup.requestedById
    ? (requesterNames.get(backup.requestedById) ?? null)
    : null,
  serverVersion: backup.serverVersion,
  sizeBytes: backup.sizeBytes === null ? null : backup.sizeBytes.toString(),
  startedAt: backup.startedAt,
  status: backup.status,
  toolVersion: backup.toolVersion,
});

const scopeOf = (connection: DatabaseConnectionRecord) => ({
  connectionId: connection.id,
  organizationId: connection.organizationId,
});

const requireSqlAccess = async (
  headers: Headers,
  input: {
    connectionId: string;
    connectionVersion: string;
    confirmWriteTo?: string | undefined;
  }
) => {
  const { connection, user } = await requireConnectionPermission(
    headers,
    input.connectionId,
    "read"
  );
  const authorize = (action: string) =>
    requireOrganizationPermission(
      user.id,
      connection.organizationId,
      "databases",
      action
    );
  await authorize("query");
  if (input.confirmWriteTo !== undefined) {
    await authorize("write");
  }
  if (
    connection.updatedAt.toISOString() !== input.connectionVersion ||
    (input.confirmWriteTo !== undefined &&
      input.confirmWriteTo !== connection.name)
  ) {
    throw new ApiError(
      "CONFLICT",
      "The connection changed. Reload and check the target before running SQL.",
      409
    );
  }
  return { connection, user };
};

export const databaseConnectionsRouter = {
  tables: os.databaseConnections.tables.handler(async ({ context, input }) => {
    const { connection } = await requireSqlAccess(context.headers, input);
    const catalog = await withDatabaseErrors(() =>
      listDatabaseTables(connection)
    );
    return {
      data: {
        ...catalog,
        tables: catalog.tables.map((row) => tableSchema.parse(row)),
      },
    };
  }),
  query: os.databaseConnections.query.handler(async ({ context, input }) => {
    const { connection, user } = await requireSqlAccess(context.headers, input);
    const data = await withDatabaseErrors(() =>
      runDatabaseQuery({
        actorId: user.id,
        connection,
        sql: input.sql,
        write: input.confirmWriteTo !== undefined,
      })
    );
    return { data };
  }),
  check: os.databaseConnections.check.handler(async ({ context, input }) => {
    const { connection } = await requireConnectionPermission(
      context.headers,
      input.connectionId,
      "read"
    );
    const checked = await withDatabaseErrors(() =>
      checkConnection(scopeOf(connection))
    );
    return { data: toPublicConnection(checked) };
  }),
  create: os.databaseConnections.create.handler(async ({ context, input }) => {
    const user = await requireOrganizationAccess(
      context.headers,
      input.organizationId,
      "databases",
      "manage"
    );
    const connection = await withDatabaseErrors(() =>
      createConnection({
        actorId: user.id,
        environment: input.environment,
        name: input.name,
        organizationId: input.organizationId,
        requireSsl: input.requireSsl,
        url: input.url,
      })
    );
    return { data: toPublicConnection(connection) };
  }),
  delete: os.databaseConnections.delete.handler(async ({ context, input }) => {
    const { connection, user } = await requireConnectionPermission(
      context.headers,
      input.connectionId,
      "manage"
    );
    await withDatabaseErrors(() =>
      deleteConnection({ actorId: user.id, scope: scopeOf(connection) })
    );
    // Functions lose the connection with it.
    await removeGrantsOf("DATABASE", connection.id);
    return { data: { id: connection.id } };
  }),
  get: os.databaseConnections.get.handler(async ({ context, input }) => {
    const { connection } = await requireConnectionPermission(
      context.headers,
      input.connectionId,
      "read"
    );
    return { data: toPublicConnection(connection) };
  }),
  list: os.databaseConnections.list.handler(async ({ context, input }) => {
    await requireOrganizationAccess(
      context.headers,
      input.organizationId,
      "databases",
      "read"
    );
    const connections = await listConnections(input.organizationId);
    return { data: connections.map(toPublicConnection) };
  }),
  update: os.databaseConnections.update.handler(async ({ context, input }) => {
    const { connection, user } = await requireConnectionPermission(
      context.headers,
      input.connectionId,
      "manage"
    );
    const updated = await withDatabaseErrors(() =>
      updateConnection({
        actorId: user.id,
        environment: input.environment,
        name: input.name,
        requireSsl: input.requireSsl,
        scope: scopeOf(connection),
        url: input.url || undefined,
      })
    );
    return { data: toPublicConnection(updated) };
  }),
  test: os.databaseConnections.test.handler(async ({ context, input }) => {
    await requireOrganizationAccess(
      context.headers,
      input.organizationId,
      "databases",
      "manage"
    );
    const result = await withDatabaseErrors(() =>
      testConnectionUrl({ requireSsl: input.requireSsl, url: input.url })
    );
    return { data: result };
  }),
};

export const databaseBackupsRouter = {
  delete: os.databaseBackups.delete.handler(async ({ context, input }) => {
    const { backup, user } = await requireBackupPermission(
      context.headers,
      input.backupId,
      "backup"
    );
    await withDatabaseErrors(() =>
      deleteBackup(
        {
          actorId: user.id,
          scope: {
            backupId: backup.id,
            organizationId: backup.organizationId,
          },
        },
        getStorageProvider()
      )
    );
    return { data: { id: backup.id } };
  }),
  get: os.databaseBackups.get.handler(async ({ context, input }) => {
    const { backup } = await requireBackupPermission(
      context.headers,
      input.backupId,
      "read"
    );
    return {
      data: toPublicBackup(backup, await requesterNamesOf([backup])),
    };
  }),
  list: os.databaseBackups.list.handler(async ({ context, input }) => {
    const { connection } = await requireConnectionPermission(
      context.headers,
      input.connectionId,
      "read"
    );
    const backups = await listBackups({
      connectionId: connection.id,
      organizationId: connection.organizationId,
    });
    const names = await requesterNamesOf(backups);
    return { data: backups.map((backup) => toPublicBackup(backup, names)) };
  }),
  listForOrganization: os.databaseBackups.listForOrganization.handler(
    async ({ context, input }) => {
      await requireOrganizationAccess(
        context.headers,
        input.organizationId,
        "databases",
        "read"
      );
      const backups = await listBackups({
        organizationId: input.organizationId,
      });
      const names = await requesterNamesOf(backups);
      return { data: backups.map((backup) => toPublicBackup(backup, names)) };
    }
  ),
  start: os.databaseBackups.start.handler(async ({ context, input }) => {
    const { connection, user } = await requireConnectionPermission(
      context.headers,
      input.connectionId,
      "backup"
    );
    const backup = await withDatabaseErrors(() =>
      startBackup(
        { actorId: user.id, scope: scopeOf(connection) },
        getJobProvider()
      )
    );
    return {
      data: toPublicBackup(backup, await requesterNamesOf([backup])),
    };
  }),
};
