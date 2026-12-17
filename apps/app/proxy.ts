import { createAuthGuard } from "@repo/auth/middleware";

import type { NextRequest } from "next/server";
import { shopifyAppResponse } from "./app/shopify/app/launch";

const guard = createAuthGuard({
  dashboard: "/dashboard",
  protectedPrefixes: [
    "/settings",
    "/stores",
    "/graphql",
    "/flows",
    "/functions",
  ],
  signIn: "/sign-in",
});

export default function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/shopify/app") {
    return shopifyAppResponse(request);
  }
  return guard(request);
}

export const config = {
  matcher: [
    "/shopify/app",
    "/dashboard/:path*",
    "/settings/:path*",
    "/stores/:path*",
    "/graphql/:path*",
    "/flows/:path*",
    "/functions/:path*",
  ],
};
