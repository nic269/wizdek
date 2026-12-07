import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Config, getConfig } from "../../server/config";
import { setOwner, targetBindings } from "../../server/personal-config";
import { Profiles } from "../../server/profiles/repository";
import type { ProfileEdit } from "../../server/profiles/schema";
import { ControlStore } from "../../server/storage/control-store";

const mocks = vi.hoisted(() => ({ probe: vi.fn(), verifyBinding: vi.fn() }));
vi.mock("../../server/oms-api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../server/oms-api/client")>()),
  verifyBinding: mocks.verifyBinding,
}));
vi.mock("../../server/target/clients", () => ({
  clients: () => ({
    lease: async () => ({
      client: { query: vi.fn().mockResolvedValue({ rows: [] }) },
      release: vi.fn(),
    }),
  }),
}));
vi.mock("../../server/target/compatibility", () => ({ probe: mocks.probe }));
const actor = {
  email: "operator@example.test",
  id: "operator",
  name: "Operator",
};
const edit: ProfileEdit = {
  accountIds: [],
  api: {
    origin: "http://127.0.0.1:4012",
    token: { mode: "replace", value: "x".repeat(32) },
  },
  database: {
    host: "127.0.0.1",
    name: "oms",
    password: { mode: "replace", value: "fixture" },
    port: 5432,
    tls: false,
    user: "fixture",
  },
  environment: "custom",
  expectedRevision: 0,
  globalDiagnostics: true,
  id: "custom",
  name: "Custom",
};
let root: string, store: ControlStore, repository: Profiles, config: Config;
beforeEach(() => {
  vi.clearAllMocks();
  root = mkdtempSync(join(tmpdir(), "oms-profile-token-"));
  config = {
    ...getConfig(),
    allowLoopback: true,
    controlPath: join(root, "control.sqlite"),
    encryptionKey: Buffer.alloc(32, 7).toString("base64"),
  };
  store = new ControlStore(config.controlPath, config.encryptionKey);
  setOwner(store, actor.id);
  repository = new Profiles(store, config);
  mocks.probe.mockResolvedValue({
    checkedAt: new Date().toISOString(),
    databaseIdentity: null,
    features: ["logs"],
  });
});
afterEach(() => {
  store.close();
  rmSync(root, { force: true, recursive: true });
});
describe("API connection save discovery", () => {
  it("saves a v2 URL/token without manual IDs and verifies pairing first", async () => {
    mocks.verifyBinding.mockResolvedValue({
      databaseIdentity: null,
      version: 2,
    });
    await repository.save(actor, edit);
    expect(mocks.verifyBinding).toHaveBeenCalledOnce();
    expect(
      repository.revision({ profileId: "custom", revision: 1 }).connection.api
    ).toEqual({ origin: edit.api?.origin, token: "x".repeat(32) });
  });
  it("persists internally discovered v1 metadata while editor only exposes URL", async () => {
    const databaseIdentity = "2c878880-ec61-43d9-a857-1ee32038a3fd";
    mocks.verifyBinding.mockResolvedValue({
      databaseIdentity,
      deploymentId: "legacy-staging",
      version: 1,
    });
    await repository.save(actor, edit);
    expect(
      repository.revision({ profileId: "custom", revision: 1 }).connection.api
    ).toMatchObject({ databaseIdentity, deploymentId: "legacy-staging" });
    expect(
      repository.editable(actor, { profileId: "custom", revision: 1 }).api
    ).toEqual({ origin: edit.api?.origin });
  });
  it("never sends the old token to a changed API URL through a forged keep request", async () => {
    mocks.verifyBinding.mockResolvedValue({
      databaseIdentity: null,
      version: 2,
    });
    await repository.save(actor, edit);
    mocks.verifyBinding.mockClear();
    await expect(
      repository.save(actor, {
        ...edit,
        api: { origin: "http://127.0.0.1:4999", token: { mode: "keep" } },
        expectedRevision: 1,
      })
    ).rejects.toMatchObject({ code: "api_token_required" });
    expect(mocks.verifyBinding).not.toHaveBeenCalled();
    expect(repository.row("custom")?.revision).toBe(1);
  });
  it("allows an explicit replacement token for a changed URL", async () => {
    mocks.verifyBinding.mockResolvedValue({
      databaseIdentity: null,
      version: 2,
    });
    await repository.save(actor, edit);
    await repository.save(actor, {
      ...edit,
      api: {
        origin: "http://127.0.0.1:4999",
        token: { mode: "replace", value: "y".repeat(32) },
      },
      expectedRevision: 1,
    });
    expect(
      repository.revision({ profileId: "custom", revision: 2 }).connection.api
    ).toEqual({ origin: "http://127.0.0.1:4999", token: "y".repeat(32) });
  });
  it("keeps the previous revision when a replacement token is rejected", async () => {
    mocks.verifyBinding.mockResolvedValue({
      databaseIdentity: null,
      version: 2,
    });
    await repository.save(actor, edit);
    mocks.verifyBinding.mockRejectedValue(new Error("unauthorized"));
    await expect(
      repository.save(actor, {
        ...edit,
        api: {
          origin: "http://127.0.0.1:4012",
          token: { mode: "replace", value: "y".repeat(32) },
        },
        expectedRevision: 1,
      })
    ).rejects.toThrow("unauthorized");
    expect(repository.row(edit.id)?.revision).toBe(1);
    expect(
      repository.revision({ profileId: edit.id, revision: 1 }).connection.api
        ?.token
    ).toBe("x".repeat(32));
  });
  it("does not persist a profile when the API database does not match", async () => {
    mocks.verifyBinding.mockRejectedValue(new Error("different database"));
    await expect(repository.save(actor, edit)).rejects.toThrow(
      "different database"
    );
    expect(repository.row("custom")).toBeUndefined();
  });
});

describe("connection test before saving", () => {
  it("reports the database and API as working and saves nothing", async () => {
    mocks.verifyBinding.mockResolvedValue({
      databaseIdentity: null,
      version: 2,
    });
    await expect(repository.test(actor, edit)).resolves.toEqual({
      api: { ok: true },
      database: { host: "127.0.0.1", name: "oms", ok: true },
    });
    expect(repository.row("custom")).toBeUndefined();
  });
  it("skips the API when the database cannot be reached", async () => {
    mocks.probe.mockRejectedValue(
      Object.assign(new Error("refused"), { code: "ECONNREFUSED" })
    );
    await expect(repository.test(actor, edit)).resolves.toEqual({
      api: null,
      database: {
        message:
          "Database connection was refused. Check the host, port and network access.",
        ok: false,
      },
    });
    expect(mocks.verifyBinding).not.toHaveBeenCalled();
  });
  it("reports an OMS API that cannot be reached", async () => {
    mocks.verifyBinding.mockRejectedValue(new Error("socket hang up"));
    const result = await repository.test(actor, edit);
    expect(result.database.ok).toBe(true);
    expect(result.api).toEqual({
      message:
        "The OMS API could not be reached. Check the API URL and network access.",
      ok: false,
    });
  });
});

describe("personal connection bindings", () => {
  const databaseIdentity = "2c878880-ec61-43d9-a857-1ee32038a3fd";
  const compatibility = {
    checkedAt: new Date().toISOString(),
    databaseIdentity,
    features: ["logs"],
  };
  it("rejects a replacement database at saved coordinates without changing revision", async () => {
    mocks.probe.mockResolvedValue(compatibility);
    await repository.save(actor, { ...edit, api: null });
    mocks.probe.mockResolvedValue({
      ...compatibility,
      databaseIdentity: "a711124d-d6f9-48ff-8860-b3fdf04b67a1",
    });
    await expect(
      repository.save(actor, { ...edit, api: null, expectedRevision: 1 })
    ).rejects.toMatchObject({ code: "binding_mismatch" });
    expect(repository.row(edit.id)?.revision).toBe(1);
    expect(targetBindings(store)).toHaveLength(1);
  });
  it("inherits known production by marker across aliases and keeps its scope after re-opening", async () => {
    mocks.probe.mockResolvedValue(compatibility);
    await repository.save(actor, {
      ...edit,
      api: null,
      environment: "production",
      id: "prod-a",
    });
    const saved = await repository.save(actor, {
      ...edit,
      accountIds: ["one"],
      api: null,
      database: { ...edit.database, host: "127.0.0.2" },
      environment: "staging",
      globalDiagnostics: false,
    });
    expect(saved.safetyClass).toBe("production");
    store.close();
    store = new ControlStore(config.controlPath, config.encryptionKey);
    repository = new Profiles(store, config);
    expect(
      repository.resolve(actor, {
        profileId: saved.id,
        revision: saved.revision,
      }).connection
    ).toMatchObject({ accountIds: ["one"], globalDiagnostics: false });
  });
  it("allows editing a previously staging profile after another save classified the database as production", async () => {
    await repository.save(actor, { ...edit, api: null });
    await repository.save(actor, {
      ...edit,
      api: null,
      environment: "production",
      id: "prod-a",
    });
    const ref = { profileId: edit.id, revision: 1 };
    expect(() => repository.resolve(actor, ref)).toThrowError(
      expect.objectContaining({ code: "safety_mismatch" })
    );
    expect(repository.editable(actor, ref)).toHaveProperty("database");
    const saved = await repository.save(actor, {
      ...edit,
      api: null,
      expectedRevision: 1,
    });
    expect(saved.safetyClass).toBe("production");
  });
  it("commits only one concurrent save for the same revision", async () => {
    const same = { ...edit, api: null };
    const results = await Promise.allSettled([
      repository.save(actor, same),
      repository.save(actor, same),
    ]);
    expect(
      results.filter((result) => result.status === "fulfilled")
    ).toHaveLength(1);
    expect(
      results.find((result) => result.status === "rejected")
    ).toMatchObject({ reason: { code: "revision_conflict" } });
    expect(repository.row(edit.id)?.revision).toBe(1);
  });
});
