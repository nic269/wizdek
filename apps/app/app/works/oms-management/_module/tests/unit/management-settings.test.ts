import { describe, expect, it } from "vitest";
import {
  readResources,
  readSettings,
  updateSettings,
  writeResources,
} from "../../server/settings";
import { temporaryControlStore } from "../fixtures/control-store";

describe("personal connection settings", () => {
  it("isolates write access by profile and target and rejects an outdated edit", () => {
    const fixture = temporaryControlStore();
    try {
      const { config } = fixture;
      const { version } = readSettings(config, "first", "db-one");
      updateSettings(config, "first", "db-one", version, {
        enabled: true,
        section: "writes",
      });
      expect(readSettings(config, "first", "db-one").writable).toBe(true);
      expect(readSettings(config, "second", "db-one").writable).toBe(false);
      expect(readSettings(config, "first", "db-two").writable).toBe(false);
      expect(() =>
        updateSettings(config, "first", "db-one", version, {
          enabled: false,
          section: "writes",
        })
      ).toThrow(expect.objectContaining({ code: "settings_conflict" }));
    } finally {
      fixture.close();
    }
  });
  it("preserves stored secrets only for the same endpoint and omits them from public settings", () => {
    const fixture = temporaryControlStore();
    try {
      const { config, store } = fixture;
      const location = {
        bucket: "fixture-bucket",
        endpoint: "https://one.example.test",
        forcePathStyle: false,
        prefix: "stage",
        region: "auto",
      };
      const credentials = {
        accessKeyId: "fixture-id",
        secretAccessKey: "fixture-secret",
        sessionToken: "fixture-token",
      };
      writeResources(store, "db-one", {
        encryptionKey: "fixture-data-key",
        storage: { ...location, credentials },
      });
      const settings = () => readSettings(config, "p", "db-one");
      const masked = JSON.stringify(settings());
      for (const value of [...Object.values(credentials), "fixture-data-key"]) {
        expect(masked).not.toContain(value);
      }
      const updateStorage = (
        storage: typeof location & { credentials?: typeof credentials | null }
      ) =>
        updateSettings(config, "p", "db-one", settings().version, {
          section: "storage",
          storage,
        });
      updateStorage({ ...location, prefix: "other" });
      expect(readResources(config, "db-one").storage?.credentials).toEqual(
        credentials
      );
      expect(readResources(config, "db-two")).toEqual({});
      expect(() =>
        updateStorage({ ...location, endpoint: "https://two.example.test" })
      ).toThrow(
        expect.objectContaining({ code: "storage_credentials_required" })
      );
      updateStorage({ ...location, credentials: null });
      expect(settings().storage?.hasCredentials).toBe(false);
      expect(settings().hasEncryptionKey).toBe(true);
      updateSettings(config, "p", "db-one", settings().version, {
        key: null,
        section: "key",
      });
      expect(settings().hasEncryptionKey).toBe(false);
      expect(settings().storage?.bucket).toBe(location.bucket);
    } finally {
      fixture.close();
    }
  });
});
