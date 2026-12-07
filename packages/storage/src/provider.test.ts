import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { S3Client } from "@aws-sdk/client-s3";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertStorageProviderConfiguration,
  getStorageProvider,
  getStorageProviderStatus,
  StorageConfigurationError,
} from ".";
import {
  assertDeletablePrefix,
  buildTenantObjectKey,
  organizationObjectPrefix,
  type StorageProvider,
  sanitizeObjectKeySegment,
} from "./provider";
import { createLocalStorageProvider } from "./providers/local";
import { createMemoryStorageProvider } from "./providers/memory";
import { createS3StorageProvider, isS3StorageConfigured } from "./providers/s3";

const ORGANIZATION_OBJECT_KEY_PATTERN = /^org\/org\/[a-f0-9-]+-debug.csv$/;

describe("storage provider", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
  });

  it("sanitizes tenant object keys", () => {
    expect(sanitizeObjectKeySegment("../invoice final.pdf")).toBe(
      "invoice-final.pdf"
    );
    expect(
      buildTenantObjectKey({
        fileName: "../../debug.csv",
        organizationId: "../org",
      })
    ).toMatch(ORGANIZATION_OBJECT_KEY_PATTERN);
  });

  it("uses local storage by default", async () => {
    const root = await mkdtemp(join(tmpdir(), "wizloft-storage-"));
    vi.stubEnv("LOCAL_STORAGE_DIR", root);
    expect(getStorageProviderStatus()).toEqual({
      configured: true,
      mode: "local",
      provider: "local",
      state: "configured",
    });
    const provider = getStorageProvider();

    await provider.putObject({
      body: new TextEncoder().encode("hello"),
      contentType: "text/plain",
      key: "org/acme/file.txt",
    });

    await expect(
      readFile(join(root, "org/acme/file.txt"), "utf8")
    ).resolves.toBe("hello");
    await expect(
      provider.getObject({ key: "org/acme/file.txt" })
    ).resolves.toMatchObject({
      key: "org/acme/file.txt",
      provider: "local",
    });
  });

  it("reports missing s3 credentials without throwing and falls back locally", async () => {
    const root = await mkdtemp(join(tmpdir(), "wizloft-storage-"));
    vi.stubEnv("STORAGE_PROVIDER", "s3");
    vi.stubEnv("LOCAL_STORAGE_DIR", root);
    vi.stubEnv("S3_BUCKET", "private-files");

    expect(getStorageProviderStatus()).toEqual({
      configured: false,
      message:
        "s3 storage configuration is missing: S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY.",
      mode: "durable",
      provider: "s3",
      state: "misconfigured",
    });
    await expect(
      getStorageProvider().putObject({
        body: new TextEncoder().encode("fallback"),
        contentType: "text/plain",
        key: "global/test.txt",
      })
    ).resolves.toMatchObject({ provider: "local" });
  });

  it("fails fast on partial s3 configuration in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STORAGE_PROVIDER", "s3");
    vi.stubEnv("S3_BUCKET", "private-files");

    expect(() => assertStorageProviderConfiguration()).toThrow(
      StorageConfigurationError
    );
  });

  it("detects complete s3 configuration", () => {
    expect(
      isS3StorageConfigured({
        accessKeyId: "key",
        bucket: "bucket",
        region: "auto",
        secretAccessKey: "secret",
      })
    ).toBe(true);
  });
});

const put = (provider: StorageProvider, key: string) =>
  provider.putObject({
    body: new TextEncoder().encode(key),
    contentType: "text/plain",
    key,
  });

/** Answers each S3 request from its input instead of the network. */
const stubSend = (reply: (input: Record<string, unknown>) => unknown) =>
  vi
    .spyOn(S3Client.prototype, "send")
    .mockImplementation(((command: { input: Record<string, unknown> }) =>
      Promise.resolve(reply(command.input))) as unknown as S3Client["send"]);

const s3Provider = () =>
  createS3StorageProvider({
    accessKeyId: "key",
    bucket: "bucket",
    region: "auto",
    secretAccessKey: "secret",
  });

describe("deleting a folder of objects", () => {
  it("names an organization's folder from a safe id", () => {
    expect(organizationObjectPrefix("org_1")).toBe("organizations/org_1/");
    expect(organizationObjectPrefix("../x")).toBe("organizations/x/");
  });

  it("refuses prefixes that aren't one folder inside the store", () => {
    for (const prefix of ["", "/", "organizations", "/etc/", "a/../b/"]) {
      expect(() => assertDeletablePrefix(prefix)).toThrow();
    }
    expect(() => assertDeletablePrefix("organizations/a/")).not.toThrow();
  });

  for (const [name, create] of [
    ["memory", async () => createMemoryStorageProvider()],
    [
      "local",
      async () =>
        createLocalStorageProvider(
          await mkdtemp(join(tmpdir(), "wizloft-storage-"))
        ),
    ],
  ] as const) {
    it(`deletes only the folder's objects with ${name} storage`, async () => {
      const provider = await create();
      await put(provider, "organizations/a/flow-checkpoints/1.json");
      await put(provider, "organizations/a/flow-exports/2.csv");
      await put(provider, "organizations/ab/flow-exports/3.csv");

      await provider.deletePrefix({ prefix: "organizations/a/" });
      // A folder that is already gone is not an error.
      await provider.deletePrefix({ prefix: "organizations/a/" });

      await expect(
        provider.getObject({ key: "organizations/a/flow-checkpoints/1.json" })
      ).rejects.toThrow();
      await expect(
        provider.getObject({ key: "organizations/a/flow-exports/2.csv" })
      ).rejects.toThrow();
      await expect(
        provider.getObject({ key: "organizations/ab/flow-exports/3.csv" })
      ).resolves.toMatchObject({ key: "organizations/ab/flow-exports/3.csv" });
    });
  }

  it("lists and deletes every page with s3 storage", async () => {
    const pages = [
      {
        Contents: [{ Key: "organizations/a/1" }],
        IsTruncated: true,
        NextContinuationToken: "next",
      },
      { Contents: [{ Key: "organizations/a/2" }], IsTruncated: false },
    ];
    const deleted: string[] = [];
    const prefixes: string[] = [];
    const send = stubSend((request) => {
      const input = request as {
        Delete?: { Objects: { Key: string }[] };
        Prefix?: string;
      };
      if (input.Delete) {
        deleted.push(...input.Delete.Objects.map(({ Key }) => Key));
        return {};
      }
      prefixes.push(input.Prefix ?? "");
      return pages.shift();
    });
    const provider = s3Provider();

    await provider.deletePrefix({ prefix: "organizations/a/" });

    expect(prefixes).toEqual(["organizations/a/", "organizations/a/"]);
    expect(deleted).toEqual(["organizations/a/1", "organizations/a/2"]);
    send.mockRestore();
  });

  it("fails when s3 can't delete some of the objects", async () => {
    const send = stubSend((input) =>
      "Delete" in input
        ? {
            Errors: [{ Key: "organizations/a/1", Message: "Access denied" }],
          }
        : { Contents: [{ Key: "organizations/a/1" }], IsTruncated: false }
    );
    const provider = s3Provider();

    await expect(
      provider.deletePrefix({ prefix: "organizations/a/" })
    ).rejects.toThrow("Access denied");
    send.mockRestore();
  });
});
