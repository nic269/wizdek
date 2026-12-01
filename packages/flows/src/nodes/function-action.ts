import { MAIN_OUTPUT } from "../definition/node-spec";
import { functionActionSpec } from "../definition/specs/function-action";
import { defineNode, FlowItemError } from "../registry/define-node";
import { isRecord, resolveFields } from "./resolve-fields";

export const functionActionNode = defineNode(
  functionActionSpec,
  async ({ config, ctx, item }) => {
    const params = resolveFields(config.params, (text) => {
      const value = ctx.resolve(text, item);
      if (value === undefined) {
        throw new FlowItemError(`The input ${text} has no value.`);
      }
      return value;
    });
    const result = await ctx.executeFunctionAction({
      actionKey: config.actionKey,
      functionId: config.functionId,
      itemKey: item.key,
      params,
    });
    // Flow items are objects. Preserve a scalar or array as one result.
    const json = isRecord(result) ? result : { result: result ?? null };
    return { outputs: [{ handle: MAIN_OUTPUT, json }] };
  }
);
