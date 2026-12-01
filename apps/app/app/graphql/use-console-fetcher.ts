import { apiClient, getApiErrorMessage } from "@repo/api/client";
import { notifyAction } from "@repo/design-system";
import type { GraphiQLProps } from "graphiql";
import { useEffect, useMemo, useRef } from "react";
import { type OperationKind, operationOf } from "./operation-kind";

type Fetcher = GraphiQLProps["fetcher"];

export type ExecutionResult = Awaited<
  ReturnType<typeof apiClient.shopifyGraphql.execute>
>["data"];

type Outcome =
  | { kind: "response"; result: ExecutionResult }
  | { kind: "refused"; message: string };

export type ExecutionOutcome = Outcome & { durationMs: number };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const checkExecutionResult = (result: ExecutionResult): void => {
  const { graphqlErrorCount, httpStatus, userErrorCount } = result;
  if (httpStatus < 200 || httpStatus >= 300) {
    throw new Error(`Shopify returned HTTP ${httpStatus}.`);
  }
  if (graphqlErrorCount || userErrorCount) {
    throw new Error("Shopify reported errors. See the response for details.");
  }
};

const showExecutionFeedback = (
  request: Promise<ExecutionResult>,
  kind: OperationKind
) => {
  const label = kind === "mutation" ? "Mutation" : "Query";
  // A Shopify response with errors still belongs in the response editor.
  notifyAction(request.then(checkExecutionResult), {
    error: `${label} failed`,
    loading: `Running ${label.toLowerCase()}…`,
    success: `${label} completed`,
  }).catch(() => undefined);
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
  storeId,
}: {
  apiVersion: string | undefined;
  /** Asked before a mutation is sent; resolving false cancels it. */
  confirmMutation: (operationName: string | null) => Promise<boolean>;
  costDebug: boolean;
  onOutcome: (outcome: ExecutionOutcome) => void;
  storeId: string;
}): Fetcher => {
  // Read at call time so toggling cost or replacing the callbacks does not
  // rebuild the fetcher and trigger a schema reload.
  const latest = useRef({ confirmMutation, costDebug, onOutcome });
  useEffect(() => {
    latest.current = { confirmMutation, costDebug, onOutcome };
  }, [confirmMutation, costDebug, onOutcome]);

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
        report({ kind: "refused", message });
        return { errors: [{ message }] };
      }
      try {
        const request = apiClient.shopifyGraphql
          .execute({
            ...(apiVersion ? { apiVersion } : {}),
            costDebug: isRun && latest.current.costDebug,
            operationName: params.operationName ?? null,
            query: params.query,
            storeId,
            variables: isRecord(params.variables) ? params.variables : null,
          })
          .then(({ data }) => data);
        if (isRun) {
          showExecutionFeedback(request, operation.kind);
        }
        const result = await request;
        report({ kind: "response", result });
        return result.body as Record<string, unknown>;
      } catch (cause) {
        const message = getApiErrorMessage(
          cause,
          "The request could not be sent."
        );
        report({ kind: "refused", message });
        return { errors: [{ message }] };
      }
    },
    [apiVersion, storeId]
  );
};
