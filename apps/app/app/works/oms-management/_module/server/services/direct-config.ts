import { getConfig } from "../config";
import { databaseFingerprint } from "../oms-api/client";
import type { Connection } from "../profiles/schema";
import { readResources } from "../settings";
import type { DirectResources } from "./resource-schema";

export type { DirectResources, DirectStorage } from "./resource-schema";

export function directResources(connection: Connection): DirectResources {
  return readResources(getConfig(), databaseFingerprint(connection));
}
