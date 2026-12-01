import { hasPermission } from "@repo/auth/permissions";
import { executeGraphqlForUser, listStoreApiVersions } from "@repo/shopify";
import { requireStorePermission } from "./authz";
import { os } from "./implementer";
import { withGraphqlErrors } from "./shopify-errors";

export const shopifyGraphqlRouter = {
  execute: os.shopifyGraphql.execute.handler(async ({ context, input }) => {
    const { store, user } = await requireStorePermission(
      context.headers,
      input.storeId,
      "graphql",
      "query"
    );
    const result = await withGraphqlErrors(() =>
      executeGraphqlForUser({
        actorId: user.id,
        apiVersion: input.apiVersion,
        canMutate: () =>
          hasPermission({
            action: "mutate",
            module: "graphql",
            organizationId: store.organizationId,
            userId: user.id,
          }),
        costDebug: input.costDebug,
        operationName: input.operationName ?? undefined,
        query: input.query,
        scope: { organizationId: store.organizationId, storeId: store.id },
        variables: input.variables ?? undefined,
      })
    );
    return { data: result };
  }),
  versions: os.shopifyGraphql.versions.handler(async ({ context, input }) => {
    const { store } = await requireStorePermission(
      context.headers,
      input.storeId,
      "graphql",
      "query"
    );
    return {
      data: await withGraphqlErrors(() =>
        listStoreApiVersions({
          organizationId: store.organizationId,
          storeId: store.id,
        })
      ),
    };
  }),
};
