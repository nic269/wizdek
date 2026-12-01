import { ManagementError } from "./errors";

const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
export function getConfig() {
  const { env } = process;
  try {
    const publicOrigin = new URL(
      env.OMS_PUBLIC_URL ?? env.NEXT_PUBLIC_APP_URL ?? "http://localhost:4000"
    ).origin;
    const identityOrigin = new URL(
      env.WIZDEK_IDENTITY_ORIGIN ?? "http://localhost:4002"
    ).origin;
    if (env.NODE_ENV === "production" && !publicOrigin.startsWith("https://")) {
      throw new Error("Production public origin must use HTTPS.");
    }
    return {
      allowLoopback:
        env.NODE_ENV !== "production" &&
        env.OMS_ALLOW_LOCAL_CONNECTIONS === "true",
      apiOrigins: new Set(list(env.OMS_ALLOWED_API_ORIGINS)),
      controlPath:
        env.OMS_CONTROL_DB_PATH ?? ".data/oms-management/control.sqlite",
      dbHosts: new Set(list(env.OMS_ALLOWED_DB_HOSTS)),
      dbPorts: new Set(list(env.OMS_ALLOWED_DB_PORTS).map(Number)),
      encryptionKey: env.OMS_PROFILE_ENCRYPTION_KEY ?? "",
      identityOrigin,
      poolLimit: Math.min(
        10,
        Math.max(1, Number(env.OMS_POOL_LIMIT ?? 4) || 4)
      ),
      publicOrigin,
    };
  } catch {
    throw new ManagementError(
      "configuration_invalid",
      "Management configuration is invalid.",
      503
    );
  }
}
export type Config = ReturnType<typeof getConfig>;
