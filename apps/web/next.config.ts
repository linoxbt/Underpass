import type { NextConfig } from "next";

/**
 * Underpass is a static site: no Underpass server holds keys or funds, so the app is
 * exported to plain files and can be served from any static host.
 */
const config: NextConfig = {
  output: "export",
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@underpass/core"],
  images: { unoptimized: true },
};

export default config;
