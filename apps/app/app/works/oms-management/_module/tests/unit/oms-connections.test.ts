import { expect, it } from "vitest";
import {
  sidebarConnections,
  sidebarConnectionsKey,
} from "../../lib/oms-connections";

it("limits the shared navigation cache to enabled connections and the current operator", () => {
  const item = {
    id: "stage",
    enabled: true,
    hasApi: true,
    name: "Stage",
    safetyClass: "staging",
  };
  const profile = { ...item, databaseLabel: "private", writable: true };
  expect(sidebarConnections([{ ...item, enabled: false }, profile])).toEqual([
    item,
  ]);
  expect(sidebarConnectionsKey("one")).not.toEqual(
    sidebarConnectionsKey("two")
  );
});
