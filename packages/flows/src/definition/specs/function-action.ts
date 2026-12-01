import { z } from "zod";
import { defineNodeSpec, MAIN_OUTPUT } from "../node-spec";

export const functionActionSpec = defineNodeSpec({
  category: "action",
  configSchema: z.object({
    actionKey: z.string().min(1, "Choose an action."),
    functionId: z.string().min(1, "Choose a function."),
    params: z.record(z.string(), z.unknown()).default({}),
  }),
  description:
    "Calls an exported function action and passes its return value to the next step.",
  // Replaying the node reattaches to the invocation for this run, node and item.
  idempotent: true,
  label: "Run function action",
  mode: "item",
  outputs: [MAIN_OUTPUT],
  type: "function.action",
});
