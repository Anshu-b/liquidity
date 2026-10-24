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
};

export default nextConfig;
