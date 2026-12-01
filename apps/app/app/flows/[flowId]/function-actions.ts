import type { apiClient } from "@repo/api/client";
import type { FlowDefinition, FlowIssue } from "@repo/flows/definition";

export type FlowAction = Awaited<
  ReturnType<typeof apiClient.functions.listFlowActions>
>["data"][number];

export const FUNCTION_ACTION = "function.action";
export const paletteActionId = (action: FlowAction) =>
  `${FUNCTION_ACTION}/${action.functionId}/${action.key}`;

export const findFlowAction = (
  actions: FlowAction[],
  config: Record<string, unknown>
) =>
  actions.find(
    (action) =>
      action.functionId === config.functionId && action.key === config.actionKey
  );

export const actionParams = (
  config: Record<string, unknown>
): Record<string, unknown> =>
  config.params &&
  typeof config.params === "object" &&
  !Array.isArray(config.params)
    ? (config.params as Record<string, unknown>)
    : {};

export function actionIssues(
  definition: FlowDefinition,
  actions: FlowAction[]
): FlowIssue[] {
  const issues: FlowIssue[] = [];
  for (const node of definition.nodes) {
    if (node.type !== FUNCTION_ACTION) {
      continue;
    }
    const action = findFlowAction(actions, node.config);
    const params = actionParams(node.config);
    const issue = (message: string) =>
      issues.push({ code: "INVALID_CONFIG", message, nodeId: node.id });
    if (!action) {
      issue(
        "This function action is unavailable. Check Use in Flows in the function editor."
      );
      continue;
    }
    for (const key of action.schema.required) {
      if (params[key] === undefined || params[key] === null) {
        issue(`Map the required argument "${key}".`);
      }
    }
    for (const key of Object.keys(params)) {
      if (!Object.hasOwn(action.schema.properties, key)) {
        issue(`Remove the obsolete argument "${key}".`);
      }
    }
  }
  return issues;
}
