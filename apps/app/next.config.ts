import path from "node:path";
import { securityHeaderRoutes } from "@repo/config/security-headers";
import type { NextConfig } from "next";
import { env } from "./env";

const apiUrl = env.API_INTERNAL_URL ?? env.NEXT_PUBLIC_API_URL;

const nextConfig: NextConfig = {
  // The dev badge sits in a corner, over the phone's tab bar or top bar.
  // Build and runtime errors still open the dev overlay.
  devIndicators: false,
  experimental: {
    // How long the /api rewrite waits for the API. A function's HTTP
    // trigger waits up to 90 seconds for its run, below Cloudflare's limit
    // of about 100; the console's execute route answers within 25.
    proxyTimeout: 95_000,
  },
  async headers() {
    return securityHeaderRoutes();
  },
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  async rewrites() {
    return [
      { destination: `${apiUrl}/api/auth/:path*`, source: "/api/auth/:path*" },
      { destination: `${apiUrl}/api/:path*`, source: "/api/:path*" },
      { destination: `${apiUrl}/status`, source: "/status" },
    ];
  },
  serverExternalPackages: ["pg"],
  transpilePackages: [
    "@repo/access-control",
    "@repo/api",
    "@repo/auth",
    "@repo/config",
    "@repo/design-system",
    "@repo/flows",
    "@repo/functions",
    "@t3-oss/env-core",
    "@t3-oss/env-nextjs",
  ],
};

export default nextConfig;
