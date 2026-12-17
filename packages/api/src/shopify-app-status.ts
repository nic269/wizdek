import { prisma } from "@repo/database";
import {
  decryptSecret,
  normalizeShopDomain,
  verifyAndDecodeShopifySessionToken,
  verifyShopifyOAuthHmac,
} from "@repo/shopify";
import type { Context } from "hono";

async function lookup(shopDomain: string, query: URLSearchParams) {
  const token = query.get("id_token");
  if (token?.split(".").length !== 3) {
    return null;
  }
  const candidates = await prisma.shopifyStore.findMany({
    where: { shopDomain, appId: { not: null } },
    select: {
      app: { select: { clientId: true, clientSecretEncrypted: true } },
      status: true,
      strategy: true,
      _count: { select: { oauthStates: true } },
    },
  });
  // The same shop may be registered with different apps or workspaces.
  const matches = candidates.flatMap(({ app, status, strategy, _count }) => {
    if (!app) {
      return [];
    }
    try {
      const secret = decryptSecret(app.clientSecretEncrypted);
      const claims = verifyAndDecodeShopifySessionToken(
        token,
        app.clientId,
        secret,
        shopDomain
      );
      if (
        !(Number.isSafeInteger(claims.exp) && Number.isSafeInteger(claims.nbf))
      ) {
        return [];
      }
      // Preserve the signed handoff for a separately initiated managed install.
      const resume =
        status === "PENDING" &&
        strategy === "OAUTH" &&
        !_count.oauthStates &&
        verifyShopifyOAuthHmac(query, secret);
      return [{ status, resume }];
    } catch {
      return [];
    }
  });
  return matches.length === 1 ? matches[0] : null;
}

/** Read-only. Never accept a Wizdek session in place of the Shopify signature. */
export async function handleShopifyAppStatus(context: Context) {
  context.header("Cache-Control", "private, no-store");
  const query = new URLSearchParams(await context.req.text());
  let shop: string;
  try {
    shop = normalizeShopDomain(query.get("shop") ?? "");
  } catch {
    return context.json(null);
  }
  const match = await lookup(shop, query).catch(() => {
    context.get("logger").warn("shopify.home.lookup_failed");
    return null;
  });
  return context.json(match ? { ...match, shop } : null);
}
