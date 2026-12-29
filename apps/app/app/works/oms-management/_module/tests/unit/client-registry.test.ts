import { Pool } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getConfig } from "../../server/config";
import type { Connection } from "../../server/profiles/schema";
import { ClientRegistry } from "../../server/target/clients";

const lookup = vi.hoisted(() =>
  vi.fn<() => Promise<{ address: string; family: number }[]>>()
);
vi.mock("node:dns/promises", () => ({ lookup }));
vi.mock("pg", async (importOriginal) => ({
  ...(await importOriginal<typeof import("pg")>()),
  Pool: vi.fn(
    class {
      connect = vi.fn(async () => ({ release: vi.fn() }));
      end = vi.fn(async () => undefined);
      on = vi.fn();
    }
  ),
}));

const connection: Connection = {
  accountIds: [],
  api: null,
  database: {
    host: "db.example.test",
    name: "oms",
    password: "test-only",
    port: 5432,
    tls: true,
    user: "diagnostic",
  },
  globalDiagnostics: false,
};
const config = {
  ...getConfig(),
  dbHosts: new Set([connection.database.host]),
  dbPorts: new Set([5432]),
};
const resolveTo = (address: string) =>
  lookup.mockResolvedValue([{ address, family: 4 }]);

describe("OMS database DNS changes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveTo("192.0.2.1");
  });

  it("reuses a stable address and opens one replacement for concurrent callers", async () => {
    const registry = new ClientRegistry(1);
    const lease = () => registry.lease("prod:3", connection, config);
    (await lease()).release();
    (await lease()).release();
    expect(Pool).toHaveBeenCalledTimes(1);
    resolveTo("192.0.2.2");
    const [first, second] = await Promise.all([lease(), lease()]);
    expect(Pool).toHaveBeenCalledTimes(2);
    expect(vi.mocked(Pool).mock.instances[0]?.end).toHaveBeenCalledTimes(1);
    expect(Pool).toHaveBeenLastCalledWith(
      expect.objectContaining({
        host: "192.0.2.2",
        ssl: { rejectUnauthorized: true, servername: connection.database.host },
      })
    );
    first.release();
    second.release();
    await registry.close();
  });

  it("ignores a late answer for the previous address after rotation", async () => {
    const registry = new ClientRegistry(1);
    const lease = () => registry.lease("prod:3", connection, config);
    (await lease()).release();
    let finishLookup!: () => void;
    const delayed = new Promise<Awaited<ReturnType<typeof lookup>>>(
      (resolve) => {
        finishLookup = () => resolve([{ address: "192.0.2.1", family: 4 }]);
      }
    );
    lookup.mockReturnValueOnce(delayed);
    const pending = lease();
    resolveTo("192.0.2.2");
    (await lease()).release();
    finishLookup();
    (await pending).release();
    expect(Pool).toHaveBeenCalledTimes(2);
    expect(vi.mocked(Pool).mock.instances[1]?.connect).toHaveBeenCalledTimes(2);
    await registry.close();
  });

  it("drains an active pool only after its last lease returns", async () => {
    const registry = new ClientRegistry(2);
    const old = await registry.lease("prod:3", connection, config);
    resolveTo("192.0.2.2");
    const current = await registry.lease("prod:3", connection, config);
    const [previous] = vi.mocked(Pool).mock.instances;
    expect(Pool).toHaveBeenCalledTimes(2);
    expect(previous?.end).not.toHaveBeenCalled();
    current.release();
    await expect(registry.close()).rejects.toMatchObject({
      code: "active_leases",
    });
    old.release();
    expect(previous?.end).toHaveBeenCalledTimes(1);
    await registry.close();
  });

  it("recovers after a failed lookup without falling back to the stale IP", async () => {
    const registry = new ClientRegistry(1);
    const lease = () => registry.lease("prod:3", connection, config);
    (await lease()).release();
    lookup.mockRejectedValueOnce(new Error("EAI_AGAIN"));
    await expect(lease()).rejects.toThrow("EAI_AGAIN");
    resolveTo("192.0.2.2");
    (await lease()).release();
    expect(vi.mocked(Pool).mock.instances[0]?.connect).toHaveBeenCalledTimes(1);
    expect(Pool).toHaveBeenCalledTimes(2);
    await registry.close();
  });

  it("rejects an unsafe DNS change before using a cached client", async () => {
    const registry = new ClientRegistry(1);
    (await registry.lease("prod:3", connection, config)).release();
    resolveTo("169.254.169.254");
    await expect(
      registry.lease("prod:3", connection, config)
    ).rejects.toMatchObject({
      code: "network_denied",
    });
    expect(vi.mocked(Pool).mock.instances[0]?.connect).toHaveBeenCalledTimes(1);
    await registry.close();
  });
});
