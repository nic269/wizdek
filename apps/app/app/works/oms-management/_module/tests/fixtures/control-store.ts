import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { vi } from "vitest";
import { getConfig } from "../../server/config";
import { controlStore } from "../../server/storage/control-store";

export function temporaryControlStore() {
  const dir = mkdtempSync(join(tmpdir(), "oms-control-test-"));
  vi.stubEnv("OMS_CONTROL_DB_PATH", join(dir, "control.sqlite"));
  vi.stubEnv(
    "OMS_PROFILE_ENCRYPTION_KEY",
    Buffer.alloc(32, 9).toString("base64")
  );
  const config = getConfig();
  let store = controlStore(config);
  return {
    close() {
      store.close();
      Reflect.deleteProperty(globalThis, "omsControlStore");
      vi.unstubAllEnvs();
      rmSync(dir, { force: true, recursive: true });
    },
    config,
    restart() {
      store.close();
      Reflect.deleteProperty(globalThis, "omsControlStore");
      store = controlStore(config);
    },
    get store() {
      return store;
    },
  };
}
