import type { NextConfig } from "next";

/**
 * Next.js configuration for the Liquidity scaffold.
 *
 * No image domains, rewrites, or environment-variable requirements.
 * `pnpm dev` and `pnpm build` must succeed with an empty environment.
 * Convex and sponsor SDKs are intentionally not wired here.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The in-memory gateway runs `convex-test` inside route handlers when the
  // deployment does not export functions. Leave both packages unbundled.
  serverExternalPackages: ["convex", "convex-test"],
  // `next dev` allows localhost and blocks 127.0.0.1 as a cross-origin
  // dev host. The README and Playwright use 127.0.0.1. Without this
  // entry the document renders, the client bundle never hydrates, and
  // every demo button is inert. Production ignores the list.
  allowedDevOrigins: ["127.0.0.1"],
  // The Next.js dev indicator (the floating "N") is development-only.
  // Hide it so demo screenshots of `next dev` match production, which does not ship it.
  devIndicators: false,
};

export default nextConfig;
