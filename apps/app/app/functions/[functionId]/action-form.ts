import type { CodeFunction } from "./use-function-editor";

type FunctionSignature = Pick<CodeFunction, "actions" | "paramsSchema">;
type Params = Record<string, unknown>;

/** An empty key runs the legacy main entry point. */
export function selectedActionKey(fn: FunctionSignature, requested: string) {
  if (fn.actions.some((action) => action.key === requested)) {
    return requested;
  }
  return fn.paramsSchema ? "" : (fn.actions[0]?.key ?? "");
}

/** The runnable entry points: main when it has a signature, then each action. */
export function actionOptions(fn: FunctionSignature) {
  return [
    ...(fn.paramsSchema ? [{ label: "main", value: "" }] : []),
    ...fn.actions.map(({ key, label }) => ({ label, value: key })),
  ];
}

export function actionSchema(fn: FunctionSignature, key: string) {
  return key
    ? fn.actions.find((action) => action.key === key)?.schema
    : fn.paramsSchema;
}

export function paramsToSend(
  schema: CodeFunction["paramsSchema"],
  values: Params
): Params {
  if (!schema) {
    return values;
  }
  return Object.fromEntries(
    Object.entries(schema.properties).flatMap(([key, property]) => {
      const value =
        Object.hasOwn(values, key) && values[key] !== undefined
          ? values[key]
          : property.default;
      return value === undefined ? [] : [[key, value]];
    })
  );
}

/** "Tag order" for an action's key, "main" for the main entry point. */
export function actionLabel(
  fn: Pick<CodeFunction, "actions">,
  key: string | null
) {
  if (!key) {
    return "main";
  }
  return fn.actions.find((action) => action.key === key)?.label ?? key;
}
