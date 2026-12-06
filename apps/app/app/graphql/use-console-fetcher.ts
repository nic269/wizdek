import { apiClient, getApiErrorMessage } from "@repo/api/client";
import type { GraphiQLProps } from "graphiql";
import { useEffect, useMemo, useRef } from "react";
import { operationOf } from "./operation-kind";

type Fetcher = GraphiQLProps["fetcher"];

export type ExecutionResult = Awaited<
  ReturnType<typeof apiClient.shopifyGraphql.execute>
>["data"];

type Outcome =
  | { kind: "response"; result: ExecutionResult }
  | { canceled: boolean; kind: "refused"; message: string };

export type ExecutionOutcome = Outcome & { durationMs: number };

export interface SentRun {
  costDebug: boolean;
  operationName: string | null;
  query: string;
  variables: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const variablesText = (variables: Record<string, unknown> | null) =>
  variables ? JSON.stringify(variables, null, 2) : "";

/** Sends a run through the API proxy and reports how it went. */
const send = async (
  input: Parameters<typeof apiClient.shopifyGraphql.execute>[0],
  report: (outcome: Outcome) => void
) => {
  try {
    const { data: result } = await apiClient.shopifyGraphql.execute(input);
    report({ kind: "response", result });
    return result.body as Record<string, unknown>;
  } catch (cause) {
    const message = getApiErrorMessage(cause, "The request could not be sent.");
    report({ canceled: false, kind: "refused", message });
    return { errors: [{ message }] };
  }
};

/**
 * Builds the GraphiQL fetcher for one store and API version. Requests go to
 * the API proxy, which holds the store token; the fetcher returns Shopify's
 * body as-is. Its identity changes only with the store or version, which is
 * what makes GraphiQL reload the schema.
 */
export const useConsoleFetcher = ({
  apiVersion,
  confirmMutation,
  costDebug,
  onOutcome,
  onRun,
  storeId,
}: {
  apiVersion: string | undefined;
  /** Asked before a mutation is sent; resolving false cancels it. */
  confirmMutation: (operationName: string | null) => Promise<boolean>;
  costDebug: boolean;
  onOutcome: (outcome: ExecutionOutcome) => void;
  /** Called when a run is sent to Shopify, after any confirmation. */
  onRun: (run: SentRun) => void;
  storeId: string;
}): Fetcher => {
  // Read at call time so toggling cost or replacing the callbacks does not
  // rebuild the fetcher and trigger a schema reload.
  const latest = useRef({ confirmMutation, costDebug, onOutcome, onRun });
  useEffect(() => {
    latest.current = { confirmMutation, costDebug, onOutcome, onRun };
  }, [confirmMutation, costDebug, onOutcome, onRun]);

  return useMemo<Fetcher>(
    () => async (params, options) => {
      // GraphiQL passes documentAST for runs from the editor, even if parsing
      // failed. Its schema loader only passes headers.
      const isRun = options !== undefined && "documentAST" in options;
      const startedAt = performance.now();
      const report = (outcome: Outcome) => {
        if (isRun) {
          latest.current.onOutcome({
            ...outcome,
            durationMs: Math.round(performance.now() - startedAt),
          });
        }
      };
      const operation = operationOf(params.query, params.operationName);
      if (
        operation.kind === "mutation" &&
        !(await latest.current.confirmMutation(operation.name))
      ) {
        const message = "Canceled. The mutation was not sent.";
        report({ canceled: true, kind: "refused", message });
        return { errors: [{ message }] };
      }
      const costDebugRun = isRun && latest.current.costDebug;
      const operationName = params.operationName ?? null;
      const variables = isRecord(params.variables) ? params.variables : null;
      if (isRun) {
        latest.current.onRun({
          costDebug: costDebugRun,
          operationName,
          query: params.query,
          variables: variablesText(variables),
        });
      }
      return send(
        {
          ...(apiVersion ? { apiVersion } : {}),
          costDebug: costDebugRun,
          operationName,
          query: params.query,
          storeId,
          variables,
        },
        report
      );
    },
    [apiVersion, storeId]
  );
};
