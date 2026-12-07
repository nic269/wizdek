import { prisma } from "@repo/database";
import { encryptSecret } from "@repo/security/crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  checkConnection,
  createConnection,
  DatabaseToolsError,
  deleteConnection,
  listConnections,
  testConnectionUrl,
  updateConnection,
} from "../src";
import {
  auditText,
  createOrganization,
  createScratchServer,
  urlFor,
} from "./support";

const SERVER_VERSION = /^\d+/;

const scratch = createScratchServer();
let organization: Awaited<ReturnType<typeof createOrganization>>;
let role: { password: string; username: string };
let databaseName: string;

const failureOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DatabaseToolsError) {
      return error;
    }
    throw error;
  }
  throw new Error("Expected a DatabaseToolsError.");
};

beforeAll(async () => {
  organization = await createOrganization();
  role = await scratch.createRole("conn_role");
  databaseName = await scratch.createDatabase("conn_db", role.username);
});

afterAll(async () => {
  await organization?.cleanup();
  await scratch.cleanup();
});

describe("database connections", () => {
  it("saves a reachable URL, ignoring ORM parameters, with the URL encrypted", async () => {
    const url = `${urlFor(databaseName, role)}?schema=public&connection_limit=5`;

    const connection = await createConnection({
      actorId: organization.actorId,
      name: "  Production  ",
      organizationId: organization.organizationId,
      url,
    });

    expect(connection).toMatchObject({
      databaseName,
      engine: "POSTGRESQL",
      lastCheckError: null,
      name: "Production",
      username: role.username,
    });
    expect(connection.serverVersion).toMatch(SERVER_VERSION);
    expect(connection.urlEncrypted).not.toContain(role.password);
    expect(connection.urlEncrypted).not.toContain(databaseName);
    expect(await auditText(organization.organizationId)).not.toContain(
      role.password
    );
    await expect(
      listConnections(organization.organizationId)
    ).resolves.toHaveLength(1);
  });

  it("refuses a duplicate name", async () => {
    const error = await failureOf(
      createConnection({
        actorId: organization.actorId,
        name: "Production",
        organizationId: organization.organizationId,
        url: urlFor(databaseName, role),
      })
    );
    expect(error.failure).toBe("NAME_TAKEN");
  });

  it("refuses a wrong password without revealing it", async () => {
    const wrong = { ...role, password: "Wrong-Password-Value-123" };
    const error = await failureOf(
      createConnection({
        actorId: organization.actorId,
        name: "Wrong",
        organizationId: organization.organizationId,
        url: urlFor(databaseName, wrong),
      })
    );
    expect(error.failure).toBe("CONNECTION_FAILED");
    expect(error.message).not.toContain(wrong.password);
    expect(error.message).toContain(databaseName);
  });

  it("refuses an engine that is not supported yet", async () => {
    const error = await failureOf(
      createConnection({
        actorId: organization.actorId,
        name: "MySQL",
        organizationId: organization.organizationId,
        url: "mysql://root:secret@localhost:3306/app",
      })
    );
    expect(error.failure).toBe("UNSUPPORTED_ENGINE");
  });

  it("records a failed check on the connection instead of throwing", async () => {
    const [connection] = await listConnections(organization.organizationId);
    if (!connection) {
      throw new Error("expected a connection");
    }
    const scope = {
      connectionId: connection.id,
      organizationId: organization.organizationId,
    };

    const checked = await checkConnection(scope);
    expect(checked.lastCheckError).toBeNull();
    expect(checked.lastCheckLatencyMs).toBeGreaterThanOrEqual(0);

    await prisma.$executeRawUnsafe(
      `ALTER ROLE "${role.username}" PASSWORD 'rotated-elsewhere-123'`
    );
    try {
      const failed = await checkConnection(scope);
      expect(failed.lastCheckError).toContain("password authentication failed");
      expect(failed.lastCheckError).not.toContain(role.password);
      expect(failed.lastCheckLatencyMs).toBeNull();
    } finally {
      await prisma.$executeRawUnsafe(
        `ALTER ROLE "${role.username}" PASSWORD '${role.password}'`
      );
    }
  });

  it("tests a URL without saving it, applying the SSL choice", async () => {
    const before = await prisma.databaseConnection.count();
    const result = await testConnectionUrl({
      requireSsl: false,
      url: urlFor(databaseName, role),
    });
    expect(result).toMatchObject({
      databaseName,
      engine: "POSTGRESQL",
      sslMode: "disable",
    });
    expect(result.serverVersion).toMatch(SERVER_VERSION);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    await expect(prisma.databaseConnection.count()).resolves.toBe(before);

    const wrong = await failureOf(
      testConnectionUrl({
        url: urlFor(databaseName, { ...role, password: "not-the-password" }),
      })
    );
    expect(wrong.failure).toBe("CONNECTION_FAILED");
    expect(wrong.message).not.toContain("not-the-password");
  });

  it("rewrites the stored URL when only the SSL choice changes", async () => {
    const [connection] = await listConnections(organization.organizationId);
    if (!connection) {
      throw new Error("expected a connection");
    }
    const scope = {
      connectionId: connection.id,
      organizationId: organization.organizationId,
    };
    const sameChoice = await updateConnection({
      actorId: organization.actorId,
      requireSsl: false,
      scope,
    });
    expect(sameChoice.urlEncrypted).toBe(connection.urlEncrypted);

    // As if it had been saved with TLS required.
    await prisma.databaseConnection.update({
      data: {
        sslMode: "verify-full",
        urlEncrypted: encryptSecret(
          `${urlFor(databaseName, role)}?sslmode=verify-full`
        ),
      },
      where: { id: connection.id },
    });
    const updated = await updateConnection({
      actorId: organization.actorId,
      requireSsl: false,
      scope,
    });
    expect(updated.sslMode).toBe("disable");
    expect(updated.lastCheckError).toBeNull();
  });

  it("renames, and refuses to delete while a backup is running", async () => {
    const [connection] = await listConnections(organization.organizationId);
    if (!connection) {
      throw new Error("expected a connection");
    }
    const scope = {
      connectionId: connection.id,
      organizationId: organization.organizationId,
    };

    const renamed = await updateConnection({
      actorId: organization.actorId,
      name: "EVISU production",
      scope,
    });
    expect(renamed.name).toBe("EVISU production");
    expect(renamed.urlEncrypted).toBe(connection.urlEncrypted);

    const running = await prisma.databaseBackup.create({
      data: {
        connectionId: connection.id,
        connectionName: renamed.name,
        databaseName,
        engine: "POSTGRESQL",
        organizationId: organization.organizationId,
        status: "RUNNING",
      },
    });
    const busy = await failureOf(
      deleteConnection({ actorId: organization.actorId, scope })
    );
    expect(busy.failure).toBe("CONNECTION_BUSY");

    await prisma.databaseBackup.update({
      data: { status: "COMPLETED" },
      where: { id: running.id },
    });
    await deleteConnection({ actorId: organization.actorId, scope });

    await expect(
      listConnections(organization.organizationId)
    ).resolves.toHaveLength(0);
    await expect(
      prisma.databaseBackup.findUnique({ where: { id: running.id } })
    ).resolves.toMatchObject({
      connectionId: null,
      connectionName: "EVISU production",
    });
  });

  it("does not find another organization's connection", async () => {
    const other = await createOrganization();
    try {
      const connection = await createConnection({
        actorId: other.actorId,
        name: "Theirs",
        organizationId: other.organizationId,
        url: urlFor(databaseName, role),
      });
      const error = await failureOf(
        checkConnection({
          connectionId: connection.id,
          organizationId: organization.organizationId,
        })
      );
      expect(error.failure).toBe("CONNECTION_NOT_FOUND");
    } finally {
      await other.cleanup();
    }
  });
});
