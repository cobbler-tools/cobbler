import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev-only image folder (see lib/originals.ts) can hold real family pages.
  // Keep it out of every route's traced files, so no build or deploy can pick it up.
  outputFileTracingExcludes: {
    "/*": [".local-originals/**/*"],
  },
};

export default nextConfig;
