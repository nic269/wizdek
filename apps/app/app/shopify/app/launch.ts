import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { env } from "../../../env";

export const launchHeader = "x-wizdek-shopify-launch";
export const launchSchema = z.object({
  shop: z.string().regex(/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/),
  status: z.enum([
    "CONNECTED",
    "PENDING",
    "DISCONNECTED",
    "RECONNECT_REQUIRED",
  ]),
  resume: z.boolean(),
});

async function verify(query: URLSearchParams) {
  if (!query.has("id_token")) {
    return null;
  }
  const url = new URL(
    "/api/shopify/app/status",
    env.API_INTERNAL_URL ?? env.NEXT_PUBLIC_API_URL
  );
  const response = await fetch(url, {
    method: "POST",
    body: query,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  return response.ok
    ? launchSchema.nullable().parse(await response.json())
    : null;
}

// Resolve the session once, before Next sends the per-shop frame policy.
// Overwrite any caller-supplied status and keep launch tokens out of page props.
export async function shopifyAppResponse(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const launch = await verify(query).catch(() => null);
  const headers = new Headers(request.headers);
  headers.set(launchHeader, JSON.stringify(launch));
  const clean = request.nextUrl.clone();
  if (!launch?.resume) {
    clean.search = "";
  }
  const response = NextResponse.rewrite(clean, { request: { headers } });
  const parents = launch
    ? `https://admin.shopify.com https://${launch.shop}`
    : "https://admin.shopify.com";
  response.headers.set("Content-Security-Policy", `frame-ancestors ${parents}`);
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
